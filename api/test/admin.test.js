const { test } = require('node:test');
const assert = require('node:assert/strict');
const { useDatabase, makeUser, makeAdmin, makeDriver, anonymous, PASSWORD, TRIP } = require('./helpers');
const Ride = require('../models/Ride');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');

useDatabase();
const bike = (n) => ({ bikeName: 'Bajaj', bikeModel: 'Pulsar', modelYear: '2023', color: 'Blue', registrationNumber: `reg ${n}`, licenseNumber: `lic ${n}` });

test('normal users cannot reach any admin route', async () => {
  const user = await makeUser();
  const id = user.id;
  for (const [method, path] of [
    ['get', '/admin/users'], ['get', '/admin/stats'], ['get', '/admin/live-rides'], ['get', '/admin/complaints'],
    ['get', '/admin/emergencies'], ['get', '/admin/pending-vehicles'], ['post', '/admin/create-admin'],
    ['put', `/admin/users/${id}/block`], ['del', `/admin/users/${id}`], ['put', `/admin/approve-vehicle/${id}`],
    ['put', `/admin/reject-vehicle/${id}`], ['put', `/admin/complaints/${id}/resolve`], ['put', `/admin/emergencies/${id}/resolve`],
  ]) {
    assert.equal((await user[method](path)).status, 403, path);
  }
  assert.equal((await anonymous().get('/api/admin/users')).status, 401);
});

test('driver application: apply, stay locked out until approved, then drive', async () => {
  const [admin, user] = [await makeAdmin(), await makeUser()];
  assert.equal((await user.get('/vehicles/mine')).body, null);
  assert.equal((await user.post('/vehicles/register', bike(1))).status, 201);
  assert.equal((await user.post('/vehicles/register', bike(2))).status, 400, 'one vehicle each');
  assert.equal((await user.get('/rides/requests/pending')).status, 403, 'not a driver yet');

  const [vehicle] = (await admin.get('/admin/pending-vehicles')).body;
  assert.equal(vehicle.registrationNumber, 'REG 1');
  assert.equal((await admin.put(`/admin/approve-vehicle/${vehicle._id}`)).status, 200);
  assert.equal((await user.get('/users/me')).body.isRider, true);
  assert.equal((await user.get('/rides/requests/pending')).status, 200, 'the same session can drive now');
  assert.equal((await admin.put(`/admin/reject-vehicle/${vehicle._id}`)).status, 404, 'an approved vehicle cannot be "rejected"');
});

test('a rejected applicant can apply again', async () => {
  const [admin, user] = [await makeAdmin(), await makeUser()];
  const { vehicle } = (await user.post('/vehicles/register', bike(3))).body;
  assert.equal((await admin.put(`/admin/reject-vehicle/${vehicle._id}`)).status, 200);
  assert.equal((await user.post('/vehicles/register', bike(3))).status, 201);
});

test('blocking works immediately, blocks login, and frees everyone who was waiting', async () => {
  const [admin, driver, passenger] = [await makeAdmin(), await makeDriver(), await makeUser()];
  const { data } = (await passenger.post('/rides/request', TRIP)).body;
  await driver.put(`/rides/request/${data._id}/accept`);

  const res = await admin.put(`/admin/users/${driver.id}/block`);
  assert.equal(res.status, 200);
  assert.doesNotMatch(JSON.stringify(res.body), /password|\$2/);
  assert.equal((await driver.get('/users/me')).status, 401, 'existing session is dead');
  assert.equal((await anonymous().post('/api/auth/login').send({ email: driver.email, password: PASSWORD })).status, 403);
  assert.equal((await passenger.get('/rides/requests/current')).body, null, 'the passenger is not stuck');

  await admin.put(`/admin/users/${driver.id}/block`);
  assert.equal((await driver.get('/users/me')).status, 200, 'unblocking restores access');
});

test('deleting a user cleans up after them', async () => {
  const [admin, driver, passenger] = [await makeAdmin(), await makeDriver(), await makeUser()];
  const vehicle = await Vehicle.findOne({ owner: driver.id });
  const ride = await Ride.create({ driver: driver.id, vehicle: vehicle._id, departureLocation: 'A', destination: 'B', departureTime: new Date(Date.now() + 3600e3), availableSeats: 2 });
  await passenger.post(`/bookings/create/${ride._id}`);
  assert.equal((await admin.del(`/admin/users/${driver.id}`)).status, 200);
  assert.equal(await Vehicle.exists({ owner: driver.id }), null);
  const [booking] = (await passenger.get('/bookings/my')).body;
  assert.equal(booking.status, 'CANCELLED');
  assert.equal(booking.ride.status, 'CANCELLED');
  assert.equal((await admin.del(`/admin/users/${driver.id}`)).status, 404);
});

test('admins cannot lock themselves out, and new admins need a strong password', async () => {
  const admin = await makeAdmin();
  assert.equal((await admin.put(`/admin/users/${admin.id}/block`)).status, 400);
  assert.equal((await admin.del(`/admin/users/${admin.id}`)).status, 400);
  assert.equal((await admin.post('/admin/create-admin', { name: 'Two', username: 'two@bracu-chaka', password: 'short' })).status, 400);
  assert.equal((await admin.post('/admin/create-admin', { name: 'Two', username: 'two@bracu-chaka', password: 'a-long-admin-password' })).status, 201);
  assert.equal((await User.findOne({ email: 'two@bracu-chaka' })).role, 'ADMIN');
  assert.equal((await admin.put('/admin/approve-vehicle/not-an-id')).status, 400);
});

test('SOS alerts and support tickets reach the admins', async () => {
  const [admin, driver, passenger] = [await makeAdmin(), await makeDriver(), await makeUser()];
  const { data } = (await passenger.post('/rides/request', TRIP)).body;
  await driver.put(`/rides/request/${data._id}/accept`);

  assert.equal((await passenger.post('/emergency/sos', { location: '23.77, 90.42' })).status, 201);
  assert.equal((await passenger.post('/emergency/sos', { location: { bad: 1 } })).status, 201, 'a bad location never stops an alert');
  const alerts = (await admin.get('/admin/emergencies')).body.filter((a) => a.user._id === passenger.id);
  assert.equal(alerts.length, 1, 'pressing twice updates one alert');
  assert.equal(alerts[0].user.phone.length > 5, true);
  assert.equal(alerts[0].ride.driver.name, driver.name, 'the admin can see who the driver is');

  assert.equal((await passenger.post('/support', { description: 'Rude driver', reportedUserId: driver.id, rideId: data._id })).status, 201);
  const stats = (await admin.get('/admin/stats')).body;
  assert.equal(stats.pendingComplaints, 1);
  assert.equal(stats.activeEmergencies, 1);
  assert.equal((await admin.put(`/admin/emergencies/${alerts[0]._id}/resolve`)).body.status, 'RESOLVED');
  const [ticket] = (await admin.get('/admin/complaints')).body;
  assert.equal((await admin.put(`/admin/complaints/${ticket._id}/resolve`)).body.status, 'resolved');
});
