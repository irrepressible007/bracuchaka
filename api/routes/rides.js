// api/routes/rides.js
// Two kinds of ride live here:
//   Ride         a trip a driver offers in advance; passengers book seats on it
//   RideRequest  a trip a passenger asks for now; one driver accepts it
const express = require('express');
const { randomInt } = require('crypto');
const Booking = require('../models/Booking');
const Message = require('../models/Message');
const Review = require('../models/Review');
const Ride = require('../models/Ride');
const RideRequest = require('../models/RideRequest');
const Vehicle = require('../models/Vehicle');
const config = require('../config');
const { auth, authorize, requireDriver } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { validate, text, objectId, idParams, z } = require('../middleware/validate');
const limits = require('../middleware/rateLimit');
const { blockedIds } = require('../utils/blocks');
const { isPlausibleRoadKm } = require('../utils/distance');
const realtime = require('../realtime');

const router = express.Router();
router.use(auth, authorize(['USER']));

const PERSON = 'name phone averageRating ratingCount';
const VEHICLE = 'bikeName bikeModel color registrationNumber systemImageUrl'; // never the license number

const byId = validate({ params: idParams('id') });

// ---------------------------------------------------------------------------
// Offered (shared) rides
// ---------------------------------------------------------------------------

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const searchText = z.string().trim().max(100).optional();

// @route   GET /api/rides/search?start=&destination=
router.get(
  '/search',
  validate({ query: z.object({ start: searchText, destination: searchText }) }),
  async (req, res) => {
    const { start, destination } = req.valid.query;
    const filter = {
      status: 'SCHEDULED',
      departureTime: { $gt: new Date() },
      driver: { $nin: [req.user.id, ...(await blockedIds(req.user))] },
    };
    if (start) filter.departureLocation = { $regex: escapeRegex(start), $options: 'i' };
    if (destination) filter.destination = { $regex: escapeRegex(destination), $options: 'i' };

    const rides = await Ride.find(filter)
      .populate('driver', 'name averageRating ratingCount')
      .populate('vehicle', 'bikeName bikeModel systemImageUrl')
      .sort({ departureTime: 1 })
      .limit(60)
      .lean();

    // Say whether *I* booked it, without revealing who else did.
    res.json(
      rides
        .filter((r) => r.driver && r.vehicle)
        .map(({ passengers, ...r }) => ({ ...r, booked: passengers.some((id) => id.toString() === req.user.id) }))
    );
  }
);

// @route   POST /api/rides/create
router.post(
  '/create',
  requireDriver,
  validate({
    body: z.object({
      departureLocation: text('Departure location', 200),
      destination: text('Destination', 200),
      departureTime: z.coerce.date('Please choose a departure time')
        .refine((d) => d > new Date(), 'The departure time must be in the future'),
      availableSeats: z.coerce.number('Seats must be a number').int('Seats must be a whole number')
        .min(1, 'Offer at least 1 seat').max(6, 'You can offer at most 6 seats'),
      fuelCostContribution: z.coerce.number('Fuel cost must be a number')
        .min(0, 'Fuel cost cannot be negative').max(5000, 'Fuel cost is too high'),
    }),
  }),
  async (req, res) => {
    const vehicle = await Vehicle.findOne({ owner: req.user.id, isVerified: true });
    if (!vehicle) throw new HttpError(400, 'You do not have a verified vehicle.');
    const ride = await Ride.create({ ...req.valid.body, driver: req.user.id, vehicle: vehicle._id });
    res.status(201).json({ message: 'Ride created successfully!', ride });
  }
);

// @route   GET /api/rides/mine
// @desc    Rides I have offered, with the passengers who booked
router.get('/mine', requireDriver, async (req, res) => {
  const rides = await Ride.find({ driver: req.user.id })
    .populate('passengers', 'name phone')
    .sort({ departureTime: -1 })
    .limit(50);
  res.json(rides);
});

async function closeOffer(filter, status, problem) {
  const ride = await Ride.findOneAndUpdate(
    { ...filter, status: 'SCHEDULED' },
    { $set: { status } },
    { returnDocument: 'after' }
  );
  if (!ride) throw new HttpError(400, problem);
  realtime.toUsers(ride.passengers, 'bookings_changed');
  return ride;
}

router.put('/:id/cancel', requireDriver, byId, async (req, res) => {
  const ride = await closeOffer({ _id: req.valid.params.id, driver: req.user.id }, 'CANCELLED', 'This ride can no longer be cancelled.');
  await Booking.updateMany({ ride: ride._id, status: 'CONFIRMED' }, { $set: { status: 'CANCELLED' } });
  res.json({ message: 'Ride cancelled. Your passengers can see this in My Rides.', ride });
});

router.put('/:id/complete', requireDriver, byId, async (req, res) => {
  const ride = await closeOffer(
    { _id: req.valid.params.id, driver: req.user.id, departureTime: { $lte: new Date() } },
    'COMPLETED',
    'You can complete a ride after its departure time.'
  );
  res.json({ message: 'Ride completed.', ride });
});

// ---------------------------------------------------------------------------
// Ride requests
// ---------------------------------------------------------------------------

const ACTIVE = ['pending', 'accepted', 'in_progress'];
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 5 * 60 * 1000;

// If one side confirms the ride is over and the other never does, finish it
// after this long so that neither person is stuck in a ride forever.
const AUTO_COMPLETE_MS = 30 * 60 * 1000;

async function finishStaleRides(userId) {
  await RideRequest.updateMany(
    {
      $or: [{ requester: userId }, { driver: userId }],
      status: 'in_progress',
      firstConfirmedAt: { $lte: new Date(Date.now() - AUTO_COMPLETE_MS) },
    },
    { $set: { status: 'completed' } }
  );
}

// Loads a ride the way one participant is allowed to see it. The start PIN is
// only included for the passenger: if the driver could read it, it would no
// longer prove that the two of them have actually met.
async function rideFor(userId, filter) {
  const ride = await RideRequest.findOne(filter)
    .sort({ createdAt: -1 })
    .select('+verificationPin')
    .populate('requester', PERSON)
    .populate('driver', PERSON)
    .populate('vehicle', VEHICLE)
    .lean();
  if (!ride) return null;
  const isPassenger = ride.requester?._id.toString() === userId;
  if (!isPassenger || ride.status !== 'accepted') delete ride.verificationPin;
  return ride;
}

const announce = (ride) => realtime.toUsers([ride.requester, ride.driver], 'ride_updated', { id: ride._id });

const point = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }, 'Please select both locations from the suggestions.');

// @route   POST /api/rides/request
router.post(
  '/request',
  limits.requests,
  validate({
    body: z.object({
      startLocation: text('Start location', 300),
      destination: text('Destination', 300),
      startCoords: point,
      destCoords: point,
      distanceKm: z.number('The distance is missing').positive('Start and destination are the same place').max(300, 'That trip is too long'),
    }),
  }),
  async (req, res) => {
    const { startLocation, destination, startCoords, destCoords, distanceKm } = req.valid.body;
    if (!isPlausibleRoadKm(distanceKm, startCoords, destCoords)) {
      throw new HttpError(400, 'The distance does not match the locations. Please search for the route again.');
    }

    await finishStaleRides(req.user.id);
    if (await RideRequest.exists({ requester: req.user.id, status: { $in: ACTIVE } })) {
      throw new HttpError(409, 'You already have an active ride request.');
    }

    // The fare is always worked out here. A price sent by the client is ignored.
    const rideRequest = await RideRequest.create({
      requester: req.user.id,
      startLocation,
      destination,
      distance: `${distanceKm} km`,
      fare: Math.round(distanceKm * config.farePerKm),
    });

    realtime.toDrivers('ride_requests_changed');
    res.status(201).json({
      message: 'Ride request submitted successfully!',
      data: await rideFor(req.user.id, { _id: rideRequest._id }),
    });
  }
);

// @route   GET /api/rides/requests/pending   (drivers)
router.get('/requests/pending', requireDriver, async (req, res) => {
  const requests = await RideRequest.find({
    status: 'pending',
    requester: { $nin: [req.user.id, ...(await blockedIds(req.user))] },
    declinedBy: { $ne: req.user.id },
  })
    .populate('requester', 'name')
    .sort({ createdAt: -1 })
    .limit(60)
    .lean();
  res.json(requests.filter((r) => r.requester));
});

// @route   GET /api/rides/requests/my   (passengers)
router.get('/requests/my', async (req, res) => {
  const requests = await RideRequest.find({ requester: req.user.id })
    .populate('driver', 'name profilePhotoUrl')
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  const reviewed = (await Review.find({ reviewer: req.user.id, rideRequest: { $exists: true } }).distinct('rideRequest')).map(String);
  res.json(requests.map((r) => ({ ...r, reviewed: reviewed.includes(r._id.toString()) })));
});

// @route   GET /api/rides/requests/current?as=passenger|driver
// @desc    My ride in progress, or null. A driver can also have a request of
//          their own, so the client says which side it is asking about.
router.get(
  '/requests/current',
  validate({ query: z.object({ as: z.enum(['passenger', 'driver']).default('passenger') }) }),
  async (req, res) => {
    await finishStaleRides(req.user.id);
    const filter = req.valid.query.as === 'driver'
      ? { driver: req.user.id, status: { $in: ['accepted', 'in_progress'] } }
      : { requester: req.user.id, status: { $in: ACTIVE } };
    res.json(await rideFor(req.user.id, filter));
  }
);

// @route   PUT /api/rides/request/:id/accept   (drivers)
router.put('/request/:id/accept', requireDriver, byId, async (req, res) => {
  await finishStaleRides(req.user.id);
  if (await RideRequest.exists({ driver: req.user.id, status: { $in: ['accepted', 'in_progress'] } })) {
    throw new HttpError(409, 'You already have an active ride.');
  }
  const vehicle = await Vehicle.findOne({ owner: req.user.id, isVerified: true });
  if (!vehicle) throw new HttpError(400, 'You need a verified vehicle to accept rides.');

  // Matching on "pending" inside the update means only one driver can win.
  const ride = await RideRequest.findOneAndUpdate(
    {
      _id: req.valid.params.id,
      status: 'pending',
      requester: { $nin: [req.user.id, ...(await blockedIds(req.user))] },
    },
    {
      $set: {
        status: 'accepted',
        driver: req.user.id,
        vehicle: vehicle._id,
        verificationPin: String(randomInt(0, 10000)).padStart(4, '0'),
        pinAttempts: 0,
        pinLockedUntil: null,
      },
    },
    { returnDocument: 'after' }
  );
  if (!ride) throw new HttpError(409, 'This request is no longer available.');

  announce(ride);
  realtime.toDrivers('ride_requests_changed');
  res.json({
    message: 'Ride accepted! Please enter PIN from passenger to start.',
    rideRequest: await rideFor(req.user.id, { _id: ride._id }),
  });
});

// @route   PUT /api/rides/request/:id/reject   (drivers)
// @desc    Hide a request from my list. Other drivers can still accept it.
router.put('/request/:id/reject', requireDriver, byId, async (req, res) => {
  await RideRequest.updateOne(
    { _id: req.valid.params.id, status: 'pending' },
    { $addToSet: { declinedBy: req.user.id } }
  );
  res.json({ message: 'Request declined.' });
});

// @route   PUT /api/rides/request/:id/start-ride   (the ride's driver, with the passenger's PIN)
router.put(
  '/request/:id/start-ride',
  validate({ params: idParams('id'), body: z.object({ pin: z.string('Please enter the 4-digit PIN').regex(/^\d{4}$/, 'Please enter the 4-digit PIN') }) }),
  async (req, res) => {
    const mine = { _id: req.valid.params.id, driver: req.user.id };

    // Count the attempt before looking at the answer, so parallel guesses
    // cannot slip past the limit.
    const ride = await RideRequest.findOneAndUpdate(
      {
        ...mine,
        status: 'accepted',
        pinAttempts: { $not: { $gte: MAX_PIN_ATTEMPTS } },
        $or: [{ pinLockedUntil: null }, { pinLockedUntil: { $lte: new Date() } }],
      },
      { $inc: { pinAttempts: 1 } },
      { returnDocument: 'after' }
    ).select('+verificationPin +pinAttempts');

    if (!ride) {
      const current = await RideRequest.findOne(mine).lean();
      if (!current) throw new HttpError(404, 'Ride request not found');
      if (current.status !== 'accepted') throw new HttpError(400, 'This ride cannot be started.');
      throw new HttpError(429, 'Too many wrong PINs. Please wait 5 minutes and try again.');
    }

    if (ride.verificationPin !== req.valid.body.pin) {
      if (ride.pinAttempts >= MAX_PIN_ATTEMPTS) {
        await RideRequest.updateOne(mine, { $set: { pinAttempts: 0, pinLockedUntil: new Date(Date.now() + PIN_LOCK_MS) } });
      }
      throw new HttpError(400, 'Invalid PIN. Please ask passenger for the correct code.');
    }

    const started = await RideRequest.findOneAndUpdate({ ...mine, status: 'accepted' }, { $set: { status: 'in_progress' } });
    if (!started) throw new HttpError(409, 'The passenger has just cancelled this ride.');

    announce(ride);
    res.json({ message: 'Ride started successfully!', rideRequest: await rideFor(req.user.id, mine) });
  }
);

// @route   PUT /api/rides/request/:id/cancel   (the passenger, before the ride starts)
router.put('/request/:id/cancel', byId, async (req, res) => {
  const mine = { _id: req.valid.params.id, requester: req.user.id };
  const ride = await RideRequest.findOneAndUpdate(
    { ...mine, status: { $in: ['pending', 'accepted'] } },
    { $set: { status: 'cancelled' } },
    { returnDocument: 'after' }
  );
  if (!ride) {
    throw (await RideRequest.exists(mine))
      ? new HttpError(400, 'Cannot cancel ride at this stage.')
      : new HttpError(404, 'Ride request not found');
  }
  announce(ride);
  realtime.toDrivers('ride_requests_changed');
  res.json({ message: 'Ride request cancelled.', rideRequest: await rideFor(req.user.id, mine) });
});

// @route   PUT /api/rides/request/:id/release   (the driver, before the ride starts)
// @desc    Back out of an accepted ride. The request goes back to other drivers.
router.put('/request/:id/release', byId, async (req, res) => {
  const ride = await RideRequest.findOneAndUpdate(
    { _id: req.valid.params.id, driver: req.user.id, status: 'accepted' },
    {
      $set: { status: 'pending', driver: null, vehicle: null, verificationPin: null },
      $addToSet: { declinedBy: req.user.id },
    },
    { returnDocument: 'after' }
  );
  if (!ride) throw new HttpError(400, 'This ride can no longer be released.');
  // The next driver must not see this conversation.
  await Message.deleteMany({ rideRequest: ride._id });
  announce(ride);
  realtime.toDrivers('ride_requests_changed');
  res.json({ message: 'You have left this ride. Other drivers can accept it now.' });
});

// Both sides confirm the end of a ride that has actually started.
const confirmEnd = (side, flag) => async (req, res) => {
  const mine = { _id: req.valid.params.id, [side]: req.user.id };
  const ride = await RideRequest.findOneAndUpdate({ ...mine, status: 'in_progress' }, { $set: { [flag]: true } });
  if (!ride) {
    throw (await RideRequest.exists(mine))
      ? new HttpError(400, 'This ride is not in progress.')
      : new HttpError(404, 'Ride not found');
  }
  await RideRequest.updateOne({ ...mine, firstConfirmedAt: null }, { $set: { firstConfirmedAt: new Date() } });
  await RideRequest.updateOne(
    { ...mine, status: 'in_progress', driverEnded: true, passengerReached: true },
    { $set: { status: 'completed' } }
  );
  announce(ride);
  res.json(await rideFor(req.user.id, mine));
};

router.put('/request/:id/driver-end', byId, confirmEnd('driver', 'driverEnded'));
router.put('/request/:id/passenger-reach', byId, confirmEnd('requester', 'passengerReached'));

// ---------------------------------------------------------------------------
// Chat between the passenger and driver of a ride
// ---------------------------------------------------------------------------

async function chatRide(rideId, userId) {
  const ride = await RideRequest.findOne({ _id: rideId, $or: [{ requester: userId }, { driver: userId }] })
    .select('requester driver status')
    .lean();
  if (!ride) throw new HttpError(404, 'Ride not found');
  return ride;
}

// @route   GET /api/rides/request/:id/messages?after=<message id>
router.get(
  '/request/:id/messages',
  validate({ params: idParams('id'), query: z.object({ after: objectId.optional() }) }),
  async (req, res) => {
    const ride = await chatRide(req.valid.params.id, req.user.id);
    const { after } = req.valid.query;
    const messages = await Message.find({ rideRequest: ride._id, ...(after && { _id: { $gt: after } }) })
      .select('sender text createdAt')
      .sort({ _id: 1 })
      .limit(500)
      .lean();
    res.json(messages);
  }
);

// @route   POST /api/rides/request/:id/messages
router.post(
  '/request/:id/messages',
  limits.chat,
  validate({ params: idParams('id'), body: z.object({ text: text('Message', 1000) }) }),
  async (req, res) => {
    const ride = await chatRide(req.valid.params.id, req.user.id);
    if (!['accepted', 'in_progress'].includes(ride.status)) {
      throw new HttpError(400, 'You can chat once a driver has accepted, until the ride ends.');
    }
    const message = await Message.create({ rideRequest: ride._id, sender: req.user.id, text: req.valid.body.text });
    realtime.toUsers([ride.requester, ride.driver], 'message', { rideId: ride._id });
    res.status(201).json({ _id: message._id, sender: message.sender, text: message.text, createdAt: message.createdAt });
  }
);

module.exports = router;
