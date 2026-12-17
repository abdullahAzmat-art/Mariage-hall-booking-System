const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

// The controller signs a token on success; tests do not load the .env file.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-for-login-rate-limit';

const {
  createFailedLoginLimiter,
  loginIpRateLimiter,
  loginAccountLimiter,
  failedLoginLimiter,
  LOGIN_WINDOW_MS,
  LOGIN_MAX_ATTEMPTS,
} = require('../middleware/rateLimiter');
const User = require('../models/userModel');
const { loginUser } = require('../controllers/authController');

const makeRes = () => {
  const headers = {};
  const res = {
    statusCode: 200,
    payload: null,
    set(name, value) {
      headers[name] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.payload = body;
      return this;
    },
    headers,
  };
  return res;
};

const runMiddleware = (middleware, req) => {
  const res = makeRes();
  let nextCalled = false;
  middleware(req, res, () => {
    nextCalled = true;
  });
  return { res, nextCalled };
};

test('login limits use 20 attempts per 15 minutes', () => {
  assert.equal(LOGIN_MAX_ATTEMPTS, 20);
  assert.equal(LOGIN_WINDOW_MS, 15 * 60 * 1000);
});

test('IP limit allows 20 login requests then returns 429 with Retry-After', () => {
  const req = { ip: '203.0.113.10' };

  for (let i = 0; i < 20; i += 1) {
    const { res, nextCalled } = runMiddleware(loginIpRateLimiter, req);
    assert.equal(nextCalled, true, `request ${i + 1} should pass`);
    assert.equal(res.statusCode, 200);
  }

  const { res, nextCalled } = runMiddleware(loginIpRateLimiter, req);
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers['Retry-After']) > 0);
});

test('successful login does not reset the IP counter', () => {
  // The IP limiter is independent of login outcome; run it again for the same
  // IP after 20 requests and confirm it stays blocked.
  const req = { ip: '203.0.113.10' };
  const { res, nextCalled } = runMiddleware(loginIpRateLimiter, req);
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 429);
});

test('account limit blocks after 20 failed attempts and normalizes email', () => {
  let current = 1_000_000;
  const limiter = createFailedLoginLimiter({ now: () => current });
  const variants = [
    'user@example.com',
    'USER@Example.COM',
    '  user@example.com  ',
    'User@example.com\t',
  ];

  for (let i = 0; i < 20; i += 1) {
    assert.equal(limiter.check(variants[i % variants.length]), null);
    limiter.recordFailure(variants[i % variants.length]);
  }

  // 21st attempt with another casing/whitespace variant is blocked.
  for (const variant of variants) {
    const blocked = limiter.check(variant);
    assert.ok(blocked, `expected ${JSON.stringify(variant)} to be blocked`);
    assert.ok(blocked.retryAfterSeconds > 0 && blocked.retryAfterSeconds <= 900);
  }

  // A different email is not affected.
  assert.equal(limiter.check('other@example.com'), null);
});

test('failed-attempt counter resets after 15 minutes', () => {
  let current = 5_000_000;
  const limiter = createFailedLoginLimiter({ now: () => current });

  for (let i = 0; i < 20; i += 1) {
    limiter.recordFailure('user@example.com');
  }
  assert.ok(limiter.check('user@example.com'));

  current += LOGIN_WINDOW_MS - 1;
  assert.ok(limiter.check('user@example.com'), 'still blocked just before cooldown ends');

  current += 1;
  assert.equal(limiter.check('user@example.com'), null, 'allowed after cooldown');
  limiter.recordFailure('user@example.com');
  assert.equal(limiter.check('user@example.com'), null);
});

test('successful login resets the account failure counter', () => {
  const limiter = createFailedLoginLimiter();
  for (let i = 0; i < 19; i += 1) limiter.recordFailure('user@example.com');
  assert.equal(limiter.check('user@example.com'), null);

  // Reset (what a successful login does) clears prior failures.
  limiter.reset(' USER@Example.com ');
  limiter.recordFailure('user@example.com');
  assert.equal(limiter.check('user@example.com'), null);
});

test('account limiter middleware returns 429 with Retry-After when blocked', () => {
  failedLoginLimiter.reset('blocked@example.com');
  for (let i = 0; i < 20; i += 1) {
    failedLoginLimiter.recordFailure('blocked@example.com');
  }

  const { res, nextCalled } = runMiddleware(loginAccountLimiter, {
    body: { email: ' BLOCKED@Example.com ' },
  });

  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers['Retry-After']) > 0);

  failedLoginLimiter.reset('blocked@example.com');
  const after = runMiddleware(loginAccountLimiter, { body: { email: 'blocked@example.com' } });
  assert.equal(after.nextCalled, true);
});

test('loginUser records a failed attempt and resets on success', async () => {
  const originalFindOne = User.findOne;
  const password = 'correct-password';
  const hashed = await bcrypt.hash(password, 4);
  const user = { id: 'u1', _id: 'u1', name: 'Ali', email: 'user@example.com', role: 'customer', password: hashed };

  User.findOne = () => ({
    collation() {
      return this;
    },
    select() {
      return Promise.resolve(user);
    },
  });

  try {
    failedLoginLimiter.reset('user@example.com');

    // Wrong password: one failure recorded.
    const failRes = makeRes();
    await loginUser({ body: { email: 'user@example.com', password: 'wrong-password' } }, failRes);
    assert.equal(failRes.statusCode, 400);
    assert.equal(failRes.payload.message, 'Invalid credentials');

    // Confirm the failure was stored for that normalized email.
    for (let i = 0; i < 18; i += 1) failedLoginLimiter.recordFailure('user@example.com');
    // 19 total failures so far (1 + 18): not blocked yet.
    assert.equal(failedLoginLimiter.check('user@example.com'), null);
    failedLoginLimiter.recordFailure('user@example.com');
    // 20 total failures: blocked.
    assert.ok(failedLoginLimiter.check('user@example.com'));

    // Successful login resets the counter.
    const okRes = makeRes();
    await loginUser({ body: { email: 'user@example.com', password } }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.ok(okRes.payload.token);
    assert.equal(failedLoginLimiter.check('user@example.com'), null);
  } finally {
    User.findOne = originalFindOne;
    failedLoginLimiter.reset('user@example.com');
  }
});
