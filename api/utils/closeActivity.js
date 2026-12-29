const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const RideRequest = require('../models/RideRequest');
const realtime = require('../realtime');

// Cancels everything a user still has open. Used when an admin blocks or deletes
// an account, so that nobody is left waiting for a person who cannot respond.
async function closeActivity(userId) {
  const active = { status: { $in: ['pending', 'accepted', 'in_progress'] }, $or: [{ requester: userId }, { driver: userId }] };
  const requests = await RideRequest.find(active).select('requester driver').lean();
  await RideRequest.updateMany(active, { $set: { status: 'cancelled' } });
  for (const r of requests) realtime.toUsers([r.requester, r.driver], 'ride_updated', { id: r._id });
  realtime.toDrivers('ride_requests_changed');

  const offered = await Ride.find({ driver: userId, status: 'SCHEDULED' }).distinct('_id');
  await Ride.updateMany({ _id: { $in: offered } }, { $set: { status: 'CANCELLED' } });
  await Booking.updateMany({ ride: { $in: offered }, status: 'CONFIRMED' }, { $set: { status: 'CANCELLED' } });

  // Give back the seats this user had booked on rides that have not left yet.
  const upcoming = await Ride.find({ passengers: userId, status: 'SCHEDULED', departureTime: { $gt: new Date() } }).distinct('_id');
  for (const ride of upcoming) {
    await Ride.updateOne({ _id: ride, passengers: userId }, { $pull: { passengers: userId }, $inc: { availableSeats: 1 } });
  }
  await Booking.updateMany({ user: userId, ride: { $in: upcoming }, status: 'CONFIRMED' }, { $set: { status: 'CANCELLED' } });
}

module.exports = closeActivity;
