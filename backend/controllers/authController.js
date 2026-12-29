const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const { failedLoginLimiter } = require('../middleware/rateLimiter');

function profile({ _id, name, email, role, managerApplication }) {
  return { _id, name, email, role, managerApplication };
}

async function signIn(req, res, user, status) {
  const previous = req.sessionID;
  await new Promise((resolve, reject) => {
    req.session.regenerate(error => error ? reject(error) : resolve());
  });
  req.app.locals.disconnectSession(previous);
  req.session.userId = String(user._id);
  req.session.version = user.sessionVersion;
  req.session.expiresAt = Date.now() + req.app.locals.sessionTTL;
  await new Promise((resolve, reject) => {
    req.session.save(error => error ? reject(error) : resolve());
  });
  return res.status(status).json(profile(user));
}

function logout(req, res, next) {
  const id = req.sessionID;
  req.session.destroy(error => {
    if (error) return next(error);
    req.app.locals.disconnectSession(id);
    req.app.locals.clearSession(res);
    res.sendStatus(204);
  });
}

async function revokeAll(req, res, next) {
  await User.updateOne({ _id: req.user._id }, { $inc: { sessionVersion: 1 } });
  logout(req, res, next);
}

// @desc    Register new user
// @route   POST /api/auth/register
// @access  Public
const registerUser = async (req, res) => {
  const { name, email, password, phone } = req.body;

  if (!name || !email || !password || !phone) {
    return res.status(400).json({ message: 'Please add all fields' });
  }

  // Case-insensitive lookup so existing mixed-case emails cannot be duplicated.
  const userExists = await User.findOne({ email }).collation({ locale: 'en', strength: 2 });

  if (userExists) {
    return res.status(400).json({ message: 'User already exists' });
  }

  // Hash password
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  // Public registration always creates a customer; roles are never accepted from the client.
  const user = await User.create({
    name,
    email,
    password: hashedPassword,
    phone,
    role: 'customer',
  });

  if (user) {
    return signIn(req, res, user, 201);
  } else {
    res.status(400).json({ message: 'Invalid user data' });
  }
};

// @desc    Authenticate a user
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
  const { email, password } = req.body;

  // Password is excluded by default, so request it explicitly for comparison only.
  const user = await User.findOne({ email })
    .collation({ locale: 'en', strength: 2 })
    .select('+password +sessionVersion');

  if (user && (await bcrypt.compare(password, user.password))) {
    if (user.accountSuspended) return res.status(403).json({ message: 'Account suspended' });
    failedLoginLimiter.reset(email);
    return signIn(req, res, user, 200);
  } else {
    failedLoginLimiter.recordFailure(email);
    res.status(400).json({ message: 'Invalid credentials' });
  }
};

module.exports = {
  logout, revokeAll, currentUser: (req, res) => res.json(profile(req.user)),
  registerUser,
  loginUser,
};
