// api/routes/users.js
const express = require('express');
const User = require('../models/User');
const { auth } = require('../middleware/auth');

const router = express.Router();

// @route   GET /api/users/me
// @desc    The logged-in user, always fresh (the client uses this to notice driver approval)
router.get('/me', auth, async (req, res) => {
  const user = await User.findById(req.user.id).select('name email phone role isRider').lean();
  res.json({ ...user, id: user._id });
});

module.exports = router;
