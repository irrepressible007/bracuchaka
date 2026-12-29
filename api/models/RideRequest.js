const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const RideRequestSchema = new Schema({

  requester: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  startLocation: {
    type: String,
    required: true,
  },
  destination: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'in_progress', 'completed', 'cancelled', 'rejected'],
    default: 'pending',
  },
  driver: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  // --- New Fields for Ride Flow ---
  vehicle: {
    type: Schema.Types.ObjectId,
    ref: 'Vehicle',
    default: null
  },
  fare: {
    type: Number,
    default: 0
  },
  distance: {
    type: String, // e.g., "5.2 km"
    default: ""
  },
  driverEnded: {
    type: Boolean,
    default: false
  },
  // Only ever shown to the passenger, who reads it out to the driver.
  verificationPin: {
    type: String,
    default: null,
    select: false
  },
  pinAttempts: {
    type: Number,
    default: 0,
    select: false
  },
  pinLockedUntil: {
    type: Date,
    default: null,
    select: false
  },
  // Drivers who declined. The request stays open for everyone else.
  declinedBy: {
    type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    select: false
  },
  // When the first side confirmed the end of the ride (see AUTO_COMPLETE_MS).
  firstConfirmedAt: {
    type: Date,
    default: null
  },
  passengerReached: {
    type: Boolean,
    default: false
  }
}, { timestamps: true });

RideRequestSchema.index({ status: 1, createdAt: -1 });
RideRequestSchema.index({ requester: 1, createdAt: -1 });
RideRequestSchema.index({ driver: 1, status: 1 });

module.exports = mongoose.model('RideRequest', RideRequestSchema);
