const session = require('express-session');
const MongoStore = require('connect-mongo');
const { randomBytes } = require('node:crypto');

function configureSessions(app, env = process.env) {
  const production = env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
  const origins = env.CLIENT_ORIGINS || (production ? '' : 'http://localhost:5173,http://localhost:3000');
  const allowed = origins.split(',').map(origin => origin.trim());
  if (!allowed.every(origin => new URL(origin).origin === origin &&
      (!production || origin.startsWith('https://')))) {
    throw new Error('Configure CLIENT_ORIGINS with exact frontend origins');
  }
  const maxAge = Number(env.SESSION_TTL_MS || 28800000);
  if (!Number.isSafeInteger(maxAge) || maxAge <= 0 || maxAge > 2147483647) throw new Error('Invalid SESSION_TTL_MS');
  const mongoUrl = env.SESSION_MONGO_URI || env.MONGO_URI;
  if (production && (!mongoUrl || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32)) {
    throw new Error('Production requires MongoDB and a strong SESSION_SECRET');
  }
  if (env.TRUST_PROXY_HOPS) {
    const hops = Number(env.TRUST_PROXY_HOPS);
    if (!Number.isSafeInteger(hops) || hops < 1) throw new Error('Invalid proxy hops');
    app.set('trust proxy', hops);
  }
  const name = production ? '__Host-venuora' : 'venuora.sid';
  const cookie = {
    httpOnly: true, secure: production, path: '/',
    sameSite: production && env.CROSS_SITE_COOKIE === 'true' ? 'none' : 'lax',
  };
  const store = production || env.SESSION_MONGO_URI
    ? MongoStore.create({ mongoUrl, collectionName: 'venuoraSessions' })
    : new session.MemoryStore();
  const middleware = session({
    store, name, secret: env.SESSION_SECRET || randomBytes(48).toString('hex'),
    resave: false, saveUninitialized: false, cookie: { ...cookie, maxAge },
  });
  const corsOptions = { origin: allowed, credentials: true };

  function csrf(req, res, next) {
    res.set('Cache-Control', 'no-store');
    const origin = req.get('Origin');
    if (origin && !allowed.includes(origin)) return res.sendStatus(403);
    // Browsers require a successful CORS preflight for this custom header.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-CSRF') !== '1') {
      return res.status(403).json({ message: 'CSRF check failed' });
    }
    next();
  }

  app.locals.clearSession = res => res.clearCookie(name, cookie);
  return { middleware, csrf, corsOptions, allowed, maxAge };
}

module.exports = configureSessions;
