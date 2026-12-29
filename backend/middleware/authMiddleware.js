const User = require('../models/userModel');

async function sessionUser(session) {
  if (!session?.userId || !(session.expiresAt > Date.now())) return null;
  const user = await User.findById(session.userId).select('+sessionVersion -password');
  if (!user || user.accountSuspended || user.sessionVersion !== session.version) return null;
  return user;
}

function authenticate(optional) {
  return async (req, res, next) => {
    if (!req.session.userId && optional) return next();
    const user = await sessionUser(req.session);
    if (!user) {
      return req.session.destroy(error => {
        if (error) return next(error);
        req.app.locals.clearSession(res);
        res.status(401).json({ message: 'Not authorized' });
      });
    }
    req.user = user;
    next();
  };
}

const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: 'Not authorized for this role' });
  }
  next();
};

module.exports = { protect: authenticate(false), optionalProtect: authenticate(true), authorize, sessionUser };
