// api/routes/vehicles.js
const express = require('express');
const Vehicle = require('../models/Vehicle');
const { auth, authorize } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, text, z } = require('../middleware/validate');

const router = express.Router();

// @route   GET /api/vehicles/mine
// @desc    My vehicle and its approval state (null if I have not applied)
router.get('/mine', auth, async (req, res) => {
  res.json(await Vehicle.findOne({ owner: req.user.id }));
});

const plate = (label) => text(label, 40, 3).transform((v) => v.toUpperCase().replace(/\s+/g, ' '));
const maxYear = () => new Date().getFullYear() + 1;

// @route   POST /api/vehicles/register
// @desc    Apply to become a driver
router.post(
  '/register',
  auth,
  authorize(['USER']),
  validate({
    body: z.object({
      bikeName: text('Bike name', 60),
      bikeModel: text('Bike model', 60),
      modelYear: z.coerce.number('Model year must be a number').int('Model year must be a whole number')
        .min(1980, 'Please enter a valid model year')
        .refine((y) => y <= maxYear(), 'Please enter a valid model year'),
      color: text('Color', 30),
      registrationNumber: plate('Registration number'),
      licenseNumber: plate('License number'),
    }),
  }),
  async (req, res) => {
    const { registrationNumber, licenseNumber } = req.valid.body;
    if (await Vehicle.exists({ owner: req.user.id })) {
      throw new HttpError(400, 'You already have a vehicle registered or pending.');
    }
    if (await Vehicle.exists({ registrationNumber })) {
      throw new HttpError(400, 'This registration number is already registered.');
    }
    if (await Vehicle.exists({ licenseNumber })) {
      throw new HttpError(400, 'This license number is already registered.');
    }
    const vehicle = await Vehicle.create({ ...req.valid.body, owner: req.user.id });
    res.status(201).json({ message: 'Vehicle submitted for approval.', vehicle });
  }
);

module.exports = router;
