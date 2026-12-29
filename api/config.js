// api/config.js
// Single place where environment variables are read and checked.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });

const list = (value) => (value || '').split(',').map((s) => s.trim()).filter(Boolean);

const config = {
  get mongoUri() { return process.env.MONGO_URI; },
  get jwtSecret() { return process.env.JWT_SECRET; },
  port: Number(process.env.PORT) || 5001,

  // Only needed when the client is served from a different domain than the API.
  clientOrigins: list(process.env.CLIENT_ORIGIN).length
    ? list(process.env.CLIENT_ORIGIN)
    : ['http://localhost:5173', 'http://127.0.0.1:5173'],

  // Trust X-Forwarded-For only behind a known proxy. Otherwise anyone could
  // fake their IP address and walk around the rate limits.
  trustProxy: Boolean(process.env.VERCEL || process.env.TRUST_PROXY),

  get cloudinaryReady() {
    return Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    );
  },

  farePerKm: 25,
};

// Returns a list of configuration problems (empty when everything is fine).
config.problems = () => {
  const problems = [];
  if (!config.mongoUri) problems.push('MONGO_URI is missing');
  if (!config.jwtSecret) problems.push('JWT_SECRET is missing');
  else if (config.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  return problems;
};

module.exports = config;
