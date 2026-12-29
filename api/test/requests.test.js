const { test } = require('node:test');
const assert = require('node:assert/strict');
const { useDatabase, makeUser, makeDriver, TRIP } = require('./helpers');
const RideRequest = require('../models/RideRequest');

useDatabase();
const ask = async (passenger, trip = TRIP) => (await passenger.post('/rides/request', trip)).body.data;
const pinOf = async (passenger) => (await passenger.get('/rides/requests/current')).body.verificationPin;
const wrong = (pin) => (pin === '0000' ? '1111' : '0000');

test('the whole trip: request, accept, PIN, chat, both confirm, review', async () => {
  const [driver, passenger, stranger] = [await makeDriver(), await makeUser(), await makeUser()];
  const ride = await ask(passenger);
  assert.equal(ride.fare, 88, '3.5 km x 25 tk, worked out by the server');
  assert.ok((await driver.get('/rides/requests/pending')).body.some((r) => r._id === ride._id));

  const accepted = await driver.put(`/rides/request/${ride._id}/accept`);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.rideRequest.fare, 88, 'accepting does not change the fare');
  const pin = await pinOf(passenger);
  assert.match(pin, /^\d{4}$/);

  // The driver must have to ask for the PIN.
  const driverSees = JSON.stringify([accepted.body, (await driver.get('/rides/requests/current?as=driver')).body]);
  assert.doesNotMatch(driverSees, /verificationPin/);
  assert.doesNotMatch(JSON.stringify((await passenger.get('/rides/requests/current')).body), /SECRET-LICENSE/);

  assert.equal((await driver.put(`/rides/request/${ride._id}/driver-end`)).status, 400, 'cannot end before it starts');
  assert.equal((await driver.put(`/rides/request/${ride._id}/start-ride`, { pin: wrong(pin) })).status, 400);
  assert.equal((await stranger.put(`/rides/request/${ride._id}/start-ride`, { pin })).status, 404);
  assert.equal((await driver.put(`/rides/request/${ride._id}/start-ride`, { pin })).body.rideRequest.status, 'in_progress');

  assert.equal((await passenger.post(`/rides/request/${ride._id}/messages`, { text: 'Hello <b>there</b>' })).status, 201);
  const [message] = (await driver.get(`/rides/request/${ride._id}/messages`)).body;
  assert.equal(message.text, 'Hello <b>there</b>');
  assert.equal(message.sender, passenger.id);
  assert.deepEqual((await driver.get(`/rides/request/${ride._id}/messages?after=${message._id}`)).body, []);
  assert.equal((await stranger.get(`/rides/request/${ride._id}/messages`)).status, 404, 'strangers cannot read a chat');
  assert.equal((await stranger.post(`/rides/request/${ride._id}/messages`, { text: 'hi' })).status, 404);

  assert.equal((await passenger.put(`/rides/request/${ride._id}/cancel`)).status, 400, 'too late to cancel');
  assert.equal((await driver.put(`/rides/request/${ride._id}/driver-end`)).body.status, 'in_progress');
  assert.equal((await passenger.put(`/rides/request/${ride._id}/passenger-reach`)).body.status, 'completed');
  assert.equal((await passenger.post(`/rides/request/${ride._id}/messages`, { text: 'bye' })).status, 400, 'the chat closes');

  assert.equal((await stranger.post('/reviews', { rideRequestId: ride._id, rating: 1 })).status, 404);
  assert.equal((await passenger.post('/reviews', { rideRequestId: ride._id, rating: 9 })).status, 400);
  assert.equal((await passenger.post('/reviews', { rideRequestId: ride._id, rating: 4, comment: 'Good' })).status, 201);
  assert.equal((await passenger.post('/reviews', { rideRequestId: ride._id, rating: 1 })).status, 409);
  const profile = (await driver.get('/profile/me')).body;
  assert.deepEqual([profile.averageRating, profile.ratingCount], [4, 1]);
  assert.equal((await passenger.get('/rides/requests/my')).body[0].reviewed, true);
});

test('the client cannot choose the fare or fake the distance', async () => {
  const passenger = await makeUser();
  const cheap = await passenger.post('/rides/request', { ...TRIP, distanceKm: 0.1 });
  assert.equal(cheap.status, 400);
  assert.equal((await passenger.post('/rides/request', { ...TRIP, distanceKm: 250 })).status, 400);
  assert.equal((await passenger.post('/rides/request', { startLocation: 'A', destination: 'B', fare: 1 })).status, 400);
  assert.equal((await ask(passenger, { ...TRIP, fare: 1 })).fare, 88);
  assert.equal((await passenger.post('/rides/request', TRIP)).status, 409, 'one active request at a time');
});

test('only one of many drivers can accept a request', async () => {
  const passenger = await makeUser();
  const drivers = await Promise.all(Array.from({ length: 5 }, makeDriver));
  const ride = await ask(passenger);
  const results = await Promise.all(drivers.map((d) => d.put(`/rides/request/${ride._id}/accept`)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409, 409]);
});

test('declining hides a request from that driver only, and passengers cannot decline', async () => {
  const [first, second, passenger, other] = [await makeDriver(), await makeDriver(), await makeUser(), await makeUser()];
  const ride = await ask(passenger);
  const sees = async (d) => (await d.get('/rides/requests/pending')).body.some((r) => r._id === ride._id);
  assert.equal((await other.put(`/rides/request/${ride._id}/reject`)).status, 403);
  assert.equal((await other.put(`/rides/request/${ride._id}/accept`)).status, 403);
  await first.put(`/rides/request/${ride._id}/reject`);
  assert.deepEqual([await sees(first), await sees(second)], [false, true]);
});

test('guessing the PIN is cut off, including parallel guesses', async () => {
  const [driver, passenger] = [await makeDriver(), await makeUser()];
  const ride = await ask(passenger);
  await driver.put(`/rides/request/${ride._id}/accept`);
  const pin = await pinOf(passenger);
  const guess = (value) => driver.put(`/rides/request/${ride._id}/start-ride`, { pin: value });
  const results = await Promise.all(Array.from({ length: 12 }, () => guess(wrong(pin))));
  assert.equal(results.filter((r) => r.status === 400).length, 5);
  assert.equal((await guess(pin)).status, 429, 'even the right PIN waits');
  await RideRequest.updateOne({ _id: ride._id }, { pinLockedUntil: new Date(Date.now() - 1) });
  assert.equal((await guess(pin)).status, 200);
});

test('a driver can back out, and the next driver gets a new PIN and an empty chat', async () => {
  const [first, second, passenger] = [await makeDriver(), await makeDriver(), await makeUser()];
  const ride = await ask(passenger);
  await first.put(`/rides/request/${ride._id}/accept`);
  await passenger.post(`/rides/request/${ride._id}/messages`, { text: 'private' });
  assert.equal((await second.put(`/rides/request/${ride._id}/release`)).status, 400);
  assert.equal((await first.put(`/rides/request/${ride._id}/release`)).status, 200);
  const waiting = (await passenger.get('/rides/requests/current')).body;
  assert.deepEqual([waiting.status, waiting.driver, waiting.verificationPin], ['pending', null, undefined]);
  assert.equal((await second.put(`/rides/request/${ride._id}/accept`)).status, 200);
  assert.deepEqual((await second.get(`/rides/request/${ride._id}/messages`)).body, []);
  assert.equal((await first.get(`/rides/request/${ride._id}/messages`)).status, 404);
});

test('a ride finishes by itself when the other side never confirms', async () => {
  const [driver, passenger] = [await makeDriver(), await makeUser()];
  const ride = await ask(passenger);
  await driver.put(`/rides/request/${ride._id}/accept`);
  await driver.put(`/rides/request/${ride._id}/start-ride`, { pin: await pinOf(passenger) });
  await driver.put(`/rides/request/${ride._id}/driver-end`);
  assert.equal((await passenger.get('/rides/requests/current')).body.status, 'in_progress');
  await RideRequest.updateOne({ _id: ride._id }, { firstConfirmedAt: new Date(Date.now() - 31 * 60 * 1000) });
  assert.equal((await driver.get('/rides/requests/current?as=driver')).body, null);
  assert.equal((await RideRequest.findById(ride._id)).status, 'completed');
});

test('blocked people are never matched, whichever side did the blocking', async () => {
  const [driver, passenger] = [await makeDriver(), await makeUser()];
  const ride = await ask(passenger);
  const sees = async () => (await driver.get('/rides/requests/pending')).body.some((r) => r._id === ride._id);
  await passenger.post('/support/block', { userIdToBlock: driver.id });
  assert.equal(await sees(), false);
  assert.equal((await driver.put(`/rides/request/${ride._id}/accept`)).status, 409);
  assert.deepEqual((await passenger.get('/support/blocked')).body.map((u) => u._id), [driver.id]);
  await passenger.post('/support/unblock', { userIdToUnblock: driver.id });
  assert.equal(await sees(), true);
  await driver.post('/support/block', { userIdToBlock: passenger.id });
  assert.equal(await sees(), false);
  assert.equal((await driver.post('/support/block', { userIdToBlock: driver.id })).status, 400);
});

test("a driver's own request as a passenger does not show up as a job", async () => {
  const driver = await makeDriver();
  const ride = await ask(driver);
  assert.equal((await driver.get('/rides/requests/current?as=driver')).body, null);
  assert.equal((await driver.get('/rides/requests/current?as=passenger')).body._id, ride._id);
  assert.equal((await driver.put(`/rides/request/${ride._id}/accept`)).status, 409, 'nobody can drive themselves');
});
