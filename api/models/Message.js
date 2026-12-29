const mongoose = require('mongoose');

// A chat message between the passenger and driver of one ride request.
const MessageSchema = new mongoose.Schema({
  rideRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'RideRequest', required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true, trim: true, maxlength: 1000 },
}, { timestamps: { createdAt: true, updatedAt: false } });

MessageSchema.index({ rideRequest: 1, _id: 1 });

module.exports = mongoose.model('Message', MessageSchema);
