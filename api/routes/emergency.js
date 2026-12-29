// api/routes/emergency.js
const express = require('express');
const EmergencyAlert = require('../models/EmergencyAlert');
const RideRequest = require('../models/RideRequest');
const { auth } = require('../middleware/auth');
const { validate, z } = require('../middleware/validate');
const realtime = require('../realtime');

const router = express.Router();

// @route   POST /api/emergency/sos
// @desc    Raise an SOS alert for the admins
// Deliberately has no rate limit: pressing the button again within two minutes
// updates the open alert, so repeats never fail and never flood the admins.
router.post(
  '/sos',
  auth,
  // A strange location must never stop an alert, so it is trimmed rather than refused.
  validate({ body: z.object({ location: z.string().catch('').transform((s) => s.trim().slice(0, 200)) }) }),
  async (req, res) => {
    const location = req.valid.body.location || 'Unknown Location';
    const ride = await RideRequest.findOne({
      $or: [{ requester: req.user.id }, { driver: req.user.id }],
      status: { $in: ['accepted', 'in_progress'] },
    }).select('_id').lean();

    const alert = await EmergencyAlert.findOneAndUpdate(
      { user: req.user.id, status: 'ACTIVE', createdAt: { $gt: new Date(Date.now() - 2 * 60 * 1000) } },
      { $set: { location, ...(ride && { ride: ride._id }) } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    console.log('SOS alert raised by user', req.user.id);
    realtime.toAdmins('sos_alert', { id: alert._id });
    res.status(201).json({ message: 'Your alert has been sent to the BRACU Chaka admins.', alert });
  }
);

module.exports = router;
