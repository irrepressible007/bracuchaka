// api/models/Ride.js

const mongoose = require('mongoose');

const RideSchema = new mongoose.Schema({
  driver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  vehicle: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Vehicle',
    required: true,
  },
  departureLocation: {
    type: String,
    required: true,
  },
  destination: {
    type: String,
    required: true,
  },
  departureTime: {
    type: Date,
    required: true,
  },
  availableSeats: {
    type: Number,
    required: true,
    min: 0, // 0 means full. With 1, booking the last seat always failed.
  },
  // This array will hold the IDs of riders who book this ride
  passengers: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  }],
  status: {
    type: String,
    enum: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    default: 'SCHEDULED',
  },
  fuelCostContribution: {
    type: Number,
    required: true,
    default: 0,
  },
}, { timestamps: true });

RideSchema.index({ status: 1, departureTime: 1 });
RideSchema.index({ driver: 1, departureTime: -1 });

// This is the line that makes Ride.find() a function
module.exports = mongoose.model('Ride', RideSchema);
