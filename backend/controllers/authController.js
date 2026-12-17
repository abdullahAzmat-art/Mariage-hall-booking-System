const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const { failedLoginLimiter } = require('../middleware/rateLimiter');

// Generate JWT
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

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
    res.status(201).json({
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      token: generateToken(user._id),
    });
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
    .select('+password');

  if (user && (await bcrypt.compare(password, user.password))) {
    failedLoginLimiter.reset(email);
    res.json({
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      token: generateToken(user._id),
    });
  } else {
    failedLoginLimiter.recordFailure(email);
    res.status(400).json({ message: 'Invalid credentials' });
  }
};

module.exports = {
  registerUser,
  loginUser,
};
