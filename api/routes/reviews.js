// api/routes/reviews.js
const express = require('express');
const { Types } = require('mongoose');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const RideRequest = require('../models/RideRequest');
const User = require('../models/User');
const { auth, authorize } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, objectId, idParams, z } = require('../middleware/validate');

const router = express.Router();

// Works out who is being reviewed, after checking the reviewer really took the ride.
async function reviewTarget({ bookingId, rideRequestId }, reviewerId) {
  if (bookingId) {
    const booking = await Booking.findOne({ _id: bookingId, user: reviewerId }).populate('ride').lean();
    if (!booking?.ride) throw new HttpError(404, 'Booking not found');
    const { ride } = booking;
    const happened = ride.status === 'COMPLETED' || (ride.status !== 'CANCELLED' && ride.departureTime < new Date());
    if (booking.status !== 'CONFIRMED' || !happened) {
      throw new HttpError(400, 'You can review a ride after it has taken place');
    }
    return { booking: booking._id, ride: ride._id, driver: ride.driver };
  }

  const request = await RideRequest.findOne({ _id: rideRequestId, requester: reviewerId }).lean();
  if (!request) throw new HttpError(404, 'Ride request not found');
  if (request.status !== 'completed') throw new HttpError(400, 'Cannot review a ride that is not completed');
  return { rideRequest: request._id, driver: request.driver };
}

async function updateDriverRating(driver) {
  const [stats] = await Review.aggregate([
    { $match: { driver: new Types.ObjectId(driver) } },
    { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  await User.updateOne({ _id: driver }, { $set: { averageRating: stats.average, ratingCount: stats.count } });
}

// @route   POST /api/reviews
router.post(
  '/',
  auth,
  authorize(['USER']),
  validate({
    body: z.object({
      bookingId: objectId.optional(),
      rideRequestId: objectId.optional(),
      rating: z.coerce.number('Please select a rating').int('Please select a rating').min(1, 'Please select a rating').max(5, 'The highest rating is 5'),
      comment: z.string().trim().max(500, 'Comment must be at most 500 characters').optional(),
    }).refine((b) => b.bookingId || b.rideRequestId, 'Missing bookingId or rideRequestId'),
  }),
  async (req, res) => {
    const target = await reviewTarget(req.valid.body, req.user.id);
    const { rating, comment } = req.valid.body;

    const same = target.booking ? { booking: target.booking } : { rideRequest: target.rideRequest };
    if (await Review.exists({ ...same, reviewer: req.user.id })) {
      throw new HttpError(409, 'You have already reviewed this ride');
    }
    const review = await Review.create({ ...target, reviewer: req.user.id, rating, comment });
    await updateDriverRating(target.driver);
    res.status(201).json({ message: 'Review submitted successfully', review });
  }
);

// @route   GET /api/reviews/driver/:driverId
router.get('/driver/:driverId', auth, validate({ params: idParams('driverId') }), async (req, res) => {
  const reviews = await Review.find({ driver: req.valid.params.driverId })
    .select('rating comment reviewer createdAt')
    .populate('reviewer', 'name profilePhotoUrl')
    .sort({ createdAt: -1 })
    .limit(100);
  res.json(reviews);
});

module.exports = router;
