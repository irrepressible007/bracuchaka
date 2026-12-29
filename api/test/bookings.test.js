const { test } = require('node:test');
const assert = require('node:assert/strict');
const { useDatabase, makeUser, makeDriver, anonymous } = require('./helpers');
const Ride = require('../models/Ride');

useDatabase();
const offer = (extra = {}) => ({
  departureLocation: 'BRACU (Merul Badda)', destination: 'Mirpur 10',
  departureTime: new Date(Date.now() + 3600e3).toISOString(), availableSeats: '1', fuelCostContribution: '0', ...extra,
});
const publish = async (driver, extra) => (await driver.post('/rides/create', offer(extra))).body.ride;
const depart = (ride) => Ride.updateOne({ _id: ride._id }, { departureTime: new Date(Date.now() - 1000) });

test('drivers can offer rides, exactly as the form sends them', async () => {
  const [driver, user] = [await makeDriver(), await makeUser()];
  assert.equal((await driver.post('/rides/create', offer())).status, 201);
  assert.equal((await user.post('/rides/create', offer())).status, 403);
  for (const bad of [{ departureTime: '2020-01-01T10:00' }, { availableSeats: '0' }, { availableSeats: '99' }, { fuelCostContribution: '-5' }, { destination: ' ' }, { departureTime: '' }]) {
    assert.equal((await driver.post('/rides/create', offer(bad))).status, 400, JSON.stringify(bad));
  }
});

test('the last seat can be booked, by exactly one person', async () => {
  const driver = await makeDriver();
  const ride = await publish(driver);
  const users = await Promise.all(Array.from({ length: 6 }, () => makeUser()));
  const results = await Promise.all(users.map((u) => u.post(`/bookings/create/${ride._id}`)));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409]);
  const after = await Ride.findById(ride._id);
  assert.deepEqual([after.availableSeats, after.passengers.length], [0, 1]);
});

test('double clicking books one seat; cancelling gives it back; booking again works', async () => {
  const [driver, user] = [await makeDriver(), await makeUser()];
  const ride = await publish(driver, { availableSeats: 3 });
  const twice = await Promise.all([1, 2, 3].map(() => user.post(`/bookings/create/${ride._id}`)));
  assert.deepEqual(twice.map((r) => r.status).sort(), [201, 409, 409]);
  const seats = async () => (await Ride.findById(ride._id)).availableSeats;
  assert.equal(await seats(), 2);

  const [booking] = (await user.get('/bookings/my')).body;
  assert.equal((await (await makeUser()).put(`/bookings/${booking._id}/cancel`)).status, 404, "not someone else's");
  assert.equal((await user.put(`/bookings/${booking._id}/cancel`)).status, 200);
  assert.equal((await user.put(`/bookings/${booking._id}/cancel`)).status, 404);
  assert.equal(await seats(), 3);
  assert.equal((await user.post(`/bookings/create/${ride._id}`)).status, 201);
  assert.equal((await user.get('/bookings/my')).body.length, 1);
});

test('cannot book own, departed, cancelled or blocked rides', async () => {
  const [driver, user] = [await makeDriver(), await makeUser()];
  const [own, gone, cancelled, blocked] = await Promise.all([1, 2, 3, 4].map(() => publish(driver)));
  assert.equal((await driver.post(`/bookings/create/${own._id}`)).status, 400);
  await depart(gone);
  assert.equal((await user.post(`/bookings/create/${gone._id}`)).status, 400);
  await driver.put(`/rides/${cancelled._id}/cancel`);
  assert.equal((await user.post(`/bookings/create/${cancelled._id}`)).status, 400);
  await user.post('/support/block', { userIdToBlock: driver.id });
  assert.equal((await user.post(`/bookings/create/${blocked._id}`)).status, 404);
  assert.equal((await user.get('/rides/search')).body.some((r) => r.driver._id === driver.id), false);
});

test('search filters safely and does not reveal other passengers', async () => {
  const [driver, user, other] = [await makeDriver(), await makeUser(), await makeUser()];
  const ride = await publish(driver, { destination: 'Uttara (Sector 7)', availableSeats: 2 });
  await other.post(`/bookings/create/${ride._id}`);
  const found = (await user.get('/rides/search?destination=' + encodeURIComponent('uttara (sector'))).body;
  assert.deepEqual(found.map((r) => r._id), [ride._id], 'special characters are plain text');
  assert.equal(found[0].booked, false);
  assert.doesNotMatch(JSON.stringify(found), new RegExp(`passengers|${other.id}|phone|license`, 'i'));
  assert.equal((await other.get('/rides/search?destination=uttara')).body[0].booked, true);
  assert.equal((await user.get('/rides/search?destination[$ne]=x')).status, 200);
  const started = Date.now();
  await user.get('/rides/search?destination=' + encodeURIComponent('(a+)+$'.repeat(10)));
  assert.ok(Date.now() - started < 1000, 'a hostile pattern cannot hang the search');
});

test('drivers manage their offers; passengers are told, and can review afterwards', async () => {
  const [driver, user, rival] = [await makeDriver(), await makeUser(), await makeDriver()];
  const ride = await publish(driver);
  await user.post(`/bookings/create/${ride._id}`);
  const [booking] = (await user.get('/bookings/my')).body;
  assert.equal((await driver.get('/rides/mine')).body[0].passengers[0].name, user.name);
  assert.deepEqual((await rival.get('/rides/mine')).body, []);
  assert.equal((await rival.put(`/rides/${ride._id}/cancel`)).status, 400);
  assert.equal((await driver.put(`/rides/${ride._id}/complete`)).status, 400, 'not before it leaves');
  assert.equal((await user.post('/reviews', { bookingId: booking._id, rating: 5 })).status, 400, 'not before it leaves');

  await depart(ride);
  assert.equal((await user.put(`/bookings/${booking._id}/cancel`)).status, 400, 'too late');
  assert.equal((await driver.put(`/rides/${ride._id}/complete`)).status, 200);
  assert.equal((await user.post('/reviews', { bookingId: booking._id, rating: 5 })).status, 201);
  assert.equal((await user.get('/bookings/my')).body[0].reviewed, true);
  assert.equal((await user.get(`/reviews/driver/${driver.id}`)).body.length, 1);
  assert.equal((await anonymous().get(`/api/reviews/driver/${driver.id}`)).status, 401);
});

test('profile: fields can be cleared, and fake images are refused', async () => {
  const user = await makeUser();
  const put = () => anonymous().put('/api/profile/update').set('x-auth-token', user.token);
  assert.equal((await put().field('name', 'New Name').field('bio', 'Hi').field('year', '3')).body.user.bio, 'Hi');
  const cleared = (await put().field('name', 'New Name').field('bio', '')).body.user;
  assert.deepEqual([cleared.bio, cleared.year], [undefined, 3]);
  assert.equal((await put().field('role', 'ADMIN').field('name', 'Sneaky')).body.user.role, 'USER');
  assert.equal((await put().field('bio', 'x'.repeat(251))).status, 400);

  const fake = await put().attach('profilePhoto', Buffer.from('<script>alert(1)</script>'), { filename: 'cat.png', contentType: 'image/png' });
  assert.equal(fake.status, 400);
  const huge = await put().attach('profilePhoto', Buffer.alloc(5 * 1024 * 1024), { filename: 'big.png', contentType: 'image/png' });
  assert.equal(huge.status, 400);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  const real = await put().attach('profilePhoto', png, { filename: 'me.png', contentType: 'image/png' });
  assert.equal(real.status, 503, 'says so when photo storage is not configured');
});
