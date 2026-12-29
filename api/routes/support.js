// api/routes/support.js
const express = require('express');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, text, objectId, z } = require('../middleware/validate');
const limits = require('../middleware/rateLimit');

const router = express.Router();

// @route   POST /api/support
// @desc    Submit a support ticket or report a user
router.post(
  '/',
  auth,
  limits.support,
  validate({
    body: z.object({
      description: text('Description', 2000),
      reportedUserId: objectId.optional(),
      rideId: objectId.optional(),
    }),
  }),
  async (req, res) => {
    const { description, reportedUserId, rideId } = req.valid.body;
    if (reportedUserId && !(await User.exists({ _id: reportedUserId }))) {
      throw new HttpError(404, 'That user no longer exists.');
    }
    const ticket = await Complaint.create({
      submittedBy: req.user.id,
      description,
      reportedUser: reportedUserId,
      ride: rideId,
    });
    res.status(201).json(ticket);
  }
);

// @route   GET /api/support/blocked
// @desc    The users I have blocked
router.get('/blocked', auth, async (req, res) => {
  res.json(await User.find({ _id: { $in: req.user.blockedUsers } }).select('name').lean());
});

router.post('/block', auth, validate({ body: z.object({ userIdToBlock: objectId }) }), async (req, res) => {
  const { userIdToBlock } = req.valid.body;
  if (userIdToBlock === req.user.id) throw new HttpError(400, 'You cannot block yourself');
  if (!(await User.exists({ _id: userIdToBlock }))) throw new HttpError(404, 'User not found');
  await User.updateOne({ _id: req.user.id }, { $addToSet: { blockedUsers: userIdToBlock } });
  res.json({ message: 'User blocked successfully' });
});

router.post('/unblock', auth, validate({ body: z.object({ userIdToUnblock: objectId }) }), async (req, res) => {
  await User.updateOne({ _id: req.user.id }, { $pull: { blockedUsers: req.valid.body.userIdToUnblock } });
  res.json({ message: 'User unblocked successfully' });
});

module.exports = router;
