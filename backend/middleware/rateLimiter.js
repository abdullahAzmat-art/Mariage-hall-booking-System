// Simple in-memory fixed-window rate limiter. Each created limiter owns its
// own bucket Map, so two limiters never share counters. Requests are counted
// per user (or per IP for guests) by default, or under one shared key when
// `key` is supplied — that is how the global AI limit is enforced.
const createRateLimiter = ({ windowMs, max, message, key, now = () => Date.now() }) => {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const current = now();
    for (const [bucketKey, bucket] of buckets) {
      if (current >= bucket.resetAt) buckets.delete(bucketKey);
    }
  }, windowMs);
  cleanup.unref();

  return (req, res, next) => {
    const bucketKey = key || (req.user ? `user:${req.user.id}` : `ip:${req.ip}`);
    const current = now();
    let bucket = buckets.get(bucketKey);

    if (!bucket || current >= bucket.resetAt) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(bucketKey, bucket);
    }

    bucket.count += 1;

    if (bucket.count > max) {
      res.set('Retry-After', String(Math.ceil((bucket.resetAt - current) / 1000)));
      return res.status(429).json({
        message: message || 'Too many requests, please try again later.',
      });
    }

    next();
  };
};

const CHAT_WINDOW_MS = 60 * 1000;

// Per user: one person can send at most 12 chat messages per minute.
const chatUserRateLimiter = createRateLimiter({
  windowMs: CHAT_WINDOW_MS,
  max: Number(process.env.AI_USER_RPM) || 12,
  message: 'Too many chat messages. Please wait a minute and try again.',
});

// Global: ALL users combined share one counter, so total AI traffic stays
// below the provider's free-tier request limit. One chat message can trigger
// up to 3 model calls inside the Venuora graph, so keep this conservative.
const chatGlobalRateLimiter = createRateLimiter({
  windowMs: CHAT_WINDOW_MS,
  max: Number(process.env.AI_GLOBAL_RPM) || 18,
  key: 'global_ai_limit',
  message: 'Server is busy right now. Please try again in a few seconds.',
});

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 20;

// Emails are matched case-insensitively so changing case or adding spaces
// cannot be used to bypass the account limit.
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

// Tracks failed logins per normalized email. Incrementing a bucket is
// synchronous, so in a single Node process each update is atomic.
const createFailedLoginLimiter = ({
  windowMs = LOGIN_WINDOW_MS,
  max = LOGIN_MAX_ATTEMPTS,
  now = () => Date.now(),
} = {}) => {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const current = now();
    for (const [key, bucket] of buckets) {
      if (current >= bucket.resetAt) buckets.delete(key);
    }
  }, windowMs);
  cleanup.unref();

  const getActiveBucket = (key, current) => {
    const bucket = buckets.get(key);
    if (!bucket) return null;
    if (current >= bucket.resetAt) {
      buckets.delete(key);
      return null;
    }
    return bucket;
  };

  const check = (email) => {
    const key = normalizeEmail(email);
    if (!key) return null;
    const current = now();
    const bucket = getActiveBucket(key, current);
    if (bucket && bucket.count >= max) {
      return { retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - current) / 1000)) };
    }
    return null;
  };

  const recordFailure = (email) => {
    const key = normalizeEmail(email);
    if (!key) return;
    const current = now();
    let bucket = getActiveBucket(key, current);
    if (!bucket) {
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
  };

  const reset = (email) => {
    buckets.delete(normalizeEmail(email));
  };

  return { check, recordFailure, reset, normalizeEmail };
};

// IP limit counts every login request, whether it succeeds or fails. It is
// never reset on a successful login.
const loginIpRateLimiter = createRateLimiter({
  windowMs: LOGIN_WINDOW_MS,
  max: LOGIN_MAX_ATTEMPTS,
  message: 'Too many login attempts. Please try again later.',
});

const failedLoginLimiter = createFailedLoginLimiter();

// Middleware: reject when this email has reached its failed-attempt limit.
const loginAccountLimiter = (req, res, next) => {
  const blocked = failedLoginLimiter.check(req.body?.email);
  if (blocked) {
    res.set('Retry-After', String(blocked.retryAfterSeconds));
    return res.status(429).json({
      message: 'Too many failed login attempts. Please try again later.',
    });
  }
  next();
};

module.exports = {
  createRateLimiter,
  createFailedLoginLimiter,
  chatUserRateLimiter,
  chatGlobalRateLimiter,
  loginIpRateLimiter,
  loginAccountLimiter,
  failedLoginLimiter,
  LOGIN_WINDOW_MS,
  LOGIN_MAX_ATTEMPTS,
};
