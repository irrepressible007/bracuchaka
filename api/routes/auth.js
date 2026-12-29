// api/routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { auth, signToken } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, text, password, phone, z } = require('../middleware/validate');
const limits = require('../middleware/rateLimit');
const realtime = require('../realtime');

const router = express.Router();

const BRACU_EMAIL = /^[a-z0-9._%+-]+@(g\.)?bracu\.ac\.bd$/;

// This password was published in the project's public repository, so it can no
// longer open an admin account, even if one in the database still uses it.
const PUBLISHED_ADMIN_PASSWORD = 'admin1234@';

// Compared against when the email is unknown, so that a wrong email and a wrong
// password take the same time and reveal nothing about who has an account.
const DUMMY_HASH = bcrypt.hashSync('no-such-user', 10);

const session = (user) => ({
  token: signToken(user),
  user: {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isRider: user.isRider,
  },
});

router.post(
  '/register',
  limits.register,
  validate({
    body: z.object({
      name: text('Name', 80, 2),
      email: z.string({ error: 'Email is required' }).trim().toLowerCase()
        .regex(BRACU_EMAIL, 'Must use a valid BRACU email (@bracu.ac.bd or @g.bracu.ac.bd)'),
      password: password(),
      phone: phone.or(z.literal('')).optional(),
    }),
  }),
  async (req, res) => {
    const { name, email, phone: number } = req.valid.body;
    if (await User.exists({ email })) throw new HttpError(400, 'User already exists');

    const user = await User.create({
      name,
      email,
      phone: number || '',
      password: await bcrypt.hash(req.valid.body.password, 10),
    });
    res.status(201).json(session(user));
  }
);

router.post(
  '/login',
  limits.loginByIp,
  limits.loginByAccount,
  validate({
    body: z.object({
      email: z.string({ error: 'Email is required' }).trim().toLowerCase().min(1, 'Email is required').max(120),
      password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(200),
    }),
  }),
  async (req, res) => {
    const { email, password: attempt } = req.valid.body;
    const user = await User.findOne({ email }).select('+password +tokenVersion');
    const matches = await bcrypt.compare(attempt, user?.password || DUMMY_HASH);
    if (!user || !matches) throw new HttpError(400, 'Invalid credentials');

    if (user.isBlocked) throw new HttpError(403, 'Your account has been blocked. Please contact an administrator.');
    if (user.role === 'ADMIN' && attempt === PUBLISHED_ADMIN_PASSWORD) {
      throw new HttpError(403, 'This default password is public and has been disabled. Set a new one with: npm run admin:reset');
    }
    res.json(session(user));
  }
);

// Changing the password signs out every other device.
router.post(
  '/change-password',
  auth,
  limits.password,
  validate({ body: z.object({ currentPassword: z.string({ error: 'Current password is required' }).max(200), newPassword: password() }) }),
  async (req, res) => {
    const { currentPassword, newPassword } = req.valid.body;
    const user = await User.findById(req.user.id).select('+password +tokenVersion');
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      throw new HttpError(400, 'Your current password is not correct');
    }
    if (currentPassword === newPassword) throw new HttpError(400, 'Please choose a different password');

    user.password = await bcrypt.hash(newPassword, 10);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    realtime.disconnectUser(user.id);
    res.json({ message: 'Password changed. Other devices have been signed out.', ...session(user) });
  }
);

module.exports = router;
