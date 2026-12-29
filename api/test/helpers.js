// Starts a private in-memory MongoDB for one test file. The real database in
// api/.env is never used: dotenv does not override variables that are already set.
process.env.MONGO_URI = 'mongodb://127.0.0.1:1/not-started-yet';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-test';
for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) process.env[key] = '';

const assert = require('node:assert/strict');
const { before, after } = require('node:test');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../app');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const { signToken } = require('../middleware/auth');

function useDatabase() {
  let mongo;
  before(async () => {
    mongo = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongo.getUri();
    assert.match(process.env.MONGO_URI, /^mongodb:\/\/127\.0\.0\.1:/, 'tests must only use a local database');
    await mongoose.connect(process.env.MONGO_URI);
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  });
  after(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
}

const PASSWORD = 'correct horse battery';
const hash = bcrypt.hashSync(PASSWORD, 4);
let n = 0;

// Creates an account and returns a small client that is logged in as it.
async function makeUser(fields = {}) {
  n += 1;
  const user = await User.create({ name: `User ${n}`, email: `user${n}@g.bracu.ac.bd`, phone: `0170000000${n}`, password: hash, ...fields });
  const token = signToken(user);
  const call = (method) => (path, body) => request(app)[method](`/api${path}`).set('x-auth-token', token).send(body);
  return { id: user.id, email: user.email, name: user.name, token, get: call('get'), post: call('post'), put: call('put'), del: call('delete') };
}

const makeAdmin = () => makeUser({ role: 'ADMIN' });

async function makeDriver() {
  const driver = await makeUser({ isRider: true });
  await Vehicle.create({
    owner: driver.id, bikeName: 'Honda', bikeModel: 'Hornet', modelYear: 2022, color: 'Red',
    registrationNumber: `DHAKA-${driver.id}`, licenseNumber: `SECRET-LICENSE-${driver.id}`, isVerified: true,
  });
  return driver;
}

// BRAC University to Gulshan 1, about 3.5 km by road.
const TRIP = {
  startLocation: 'BRAC University', destination: 'Gulshan 1',
  startCoords: { lat: 23.7725, lon: 90.4253 }, destCoords: { lat: 23.7808, lon: 90.4167 },
  distanceKm: 3.5,
};

const anonymous = () => request(app);

module.exports = { useDatabase, makeUser, makeAdmin, makeDriver, anonymous, PASSWORD, TRIP, app };
