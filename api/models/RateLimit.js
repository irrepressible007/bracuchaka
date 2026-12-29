const mongoose = require('mongoose');

// Counters for middleware/rateLimit.js. MongoDB removes expired ones itself.
const RateLimitSchema = new mongoose.Schema({
  _id: String,
  hits: Number,
  resetAt: { type: Date, expires: 0 },
}, { versionKey: false });

module.exports = mongoose.model('RateLimit', RateLimitSchema);
