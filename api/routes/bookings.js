// api/routes/bookings.js
// Seats on shared rides that a driver has offered in advance.
const express = require('express');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const Ride = require('../models/Ride');
const { auth, authorize } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, idParams } = require('../middleware/validate');
const { blockedIds } = require('../utils/blocks');
const realtime = require('../realtime');

const router = express.Router();
router.use(auth, authorize(['USER']));

// @route   GET /api/bookings/my
router.get('/my', async (req, res) => {
  const bookings = await Booking.find({ user: req.user.id })
    .populate({
      path: 'ride',
      select: 'driver departureLocation destination departureTime status fuelCostContribution',
      populate: { path: 'driver', select: 'name profilePhotoUrl' },
    })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  const reviewed = (await Review.find({ reviewer: req.user.id, booking: { $exists: true } }).distinct('booking')).map(String);

  res.json(
    bookings
      .filter((b) => b.ride) // the ride may have been removed
      .map((b) => ({ ...b, reviewed: reviewed.includes(b._id.toString()) }))
  );
});

// Explains why a seat could not be taken.
async function whyNot(rideId, userId, blocked) {
  const ride = await Ride.findById(rideId).lean();
  if (!ride || blocked.some((id) => ride.driver.equals(id))) return [404, 'Ride not found'];
  if (ride.driver.toString() === userId) return [400, 'You cannot book your own ride'];
  if (ride.passengers.some((id) => id.toString() === userId)) return [409, 'You have already booked this ride'];
  if (ride.status !== 'SCHEDULED' || ride.departureTime <= new Date()) return [400, 'This ride is no longer available'];
  return [409, 'This ride is already full'];
}

// @route   POST /api/bookings/create/:rideId
router.post('/create/:rideId', validate({ params: idParams('rideId') }), async (req, res) => {
  const { rideId } = req.valid.params;
  const userId = req.user.id;
  const blocked = await blockedIds(req.user);

  // One atomic step checks every rule and takes the seat, so two people can
  // never both get the last one.
  const ride = await Ride.findOneAndUpdate(
    {
      _id: rideId,
      status: 'SCHEDULED',
      departureTime: { $gt: new Date() },
      availableSeats: { $gt: 0 },
      passengers: { $ne: userId },
      driver: { $nin: [userId, ...blocked] },
    },
    { $inc: { availableSeats: -1 }, $push: { passengers: userId } },
    { returnDocument: 'after' }
  );
  if (!ride) throw new HttpError(...(await whyNot(rideId, userId, blocked)));

  let booking;
  try {
    // Booking again after a cancellation reuses the same record.
    booking = await Booking.findOneAndUpdate(
      { ride: rideId, user: userId },
      { $set: { status: 'CONFIRMED' } },
      { upsert: true, returnDocument: 'after' }
    );
  } catch (err) {
    await Ride.updateOne({ _id: rideId, passengers: userId }, { $inc: { availableSeats: 1 }, $pull: { passengers: userId } });
    throw err;
  }

  realtime.toUsers([ride.driver], 'offers_changed');
  res.status(201).json({ message: 'Ride booked successfully!', booking });
});

// @route   PUT /api/bookings/:id/cancel
router.put('/:id/cancel', validate({ params: idParams('id') }), async (req, res) => {
  const booking = await Booking.findOne({ _id: req.valid.params.id, user: req.user.id, status: 'CONFIRMED' });
  if (!booking) throw new HttpError(404, 'Booking not found');

  const ride = await Ride.findOneAndUpdate(
    { _id: booking.ride, passengers: req.user.id, status: 'SCHEDULED', departureTime: { $gt: new Date() } },
    { $inc: { availableSeats: 1 }, $pull: { passengers: req.user.id } }
  );
  if (!ride) throw new HttpError(400, 'This ride can no longer be cancelled');

  booking.status = 'CANCELLED';
  await booking.save();
  realtime.toUsers([ride.driver], 'offers_changed');
  res.json({ message: 'Booking cancelled.', booking });
});

module.exports = router;
