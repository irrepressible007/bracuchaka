// api/routes/profile.js
const express = require('express');
const User = require('../models/User');
const config = require('../config');
const { auth } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, text, phone, z } = require('../middleware/validate');
const imageUpload = require('../middleware/upload');
const { uploadProfilePhoto } = require('../utils/cloudinary');

const router = express.Router();

const PROFILE = 'name email phone role isRider profilePhotoUrl department year bio averageRating ratingCount';

router.get('/me', auth, async (req, res) => {
  res.json(await User.findById(req.user.id).select(PROFILE));
});

// Sending an empty value clears an optional field; leaving it out keeps it.
const clearable = (schema) => z.literal('').transform(() => null).or(schema).optional();

router.put(
  '/update',
  auth,
  imageUpload('profilePhoto'),
  validate({
    body: z.object({
      name: text('Name', 80, 2).optional(),
      phone: clearable(phone),
      department: clearable(text('Department', 60)),
      year: clearable(z.coerce.number('Year must be a number').int().min(1, 'Year must be between 1 and 10').max(10, 'Year must be between 1 and 10')),
      bio: clearable(text('Bio', 250)),
    }),
  }),
  async (req, res) => {
    const $set = {};
    const $unset = {};
    for (const [field, value] of Object.entries(req.valid.body)) {
      if (value === null) $unset[field] = 1;
      else if (value !== undefined) $set[field] = value;
    }

    if (req.file) {
      if (!config.cloudinaryReady) {
        throw new HttpError(503, 'Photo uploads are not set up on this server yet. Your other changes were not saved.');
      }
      try {
        $set.profilePhotoUrl = await uploadProfilePhoto(req.file.buffer);
      } catch (err) {
        console.error('PHOTO_UPLOAD_ERROR:', err.message);
        throw new HttpError(502, 'The photo could not be uploaded. Please try again.');
      }
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set, $unset },
      { returnDocument: 'after', runValidators: true }
    ).select(PROFILE);
    res.json({ message: 'Profile updated successfully', user });
  }
);

module.exports = router;
