// api/db.js
const mongoose = require('mongoose');
const config = require('./config');

mongoose.set('strictQuery', true);

let pending = null;

// Safe to call on every request: connects once and shares the attempt between
// concurrent callers. A failed attempt is not cached, so the next one retries.
async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (!pending) {
    pending = mongoose
      .connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 })
      .finally(() => { pending = null; });
  }
  await pending;
}

module.exports = connectDB;
