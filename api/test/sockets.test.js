const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const { useDatabase, makeUser, makeAdmin, makeDriver, app, TRIP } = require('./helpers');
const realtime = require('../realtime');

useDatabase();
let server;
let url;
const sockets = [];

before(async () => {
  server = http.createServer(app);
  realtime.attach(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  sockets.forEach((s) => s.disconnect());
  server.closeAllConnections();
  server.close();
});

async function open(token) {
  const socket = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false });
  sockets.push(socket);
  socket.seen = [];
  socket.onAny((event, payload) => socket.seen.push([event, payload]));
  await new Promise((resolve, reject) => { socket.on('connect', resolve); socket.on('connect_error', reject); });
  return socket;
}
const settle = () => new Promise((r) => setTimeout(r, 200));

test('a socket without a valid login is refused', async () => {
  await assert.rejects(open(undefined), /Unauthorized/);
  await assert.rejects(open('junk'), /Unauthorized/);
});

test('live events reach only the people involved, and carry no private data', async () => {
  const [driver, passenger, stranger] = [await makeDriver(), await makeUser(), await makeUser()];
  const [d, p, s] = await Promise.all([open(driver.token), open(passenger.token), open(stranger.token)]);

  const { data } = (await passenger.post('/rides/request', TRIP)).body;
  // The old server let any visitor join any ride and listen in.
  s.emit('join_ride', data._id);
  s.emit('send_message', { rideId: data._id, text: 'spoofed' });
  await driver.put(`/rides/request/${data._id}/accept`);
  await passenger.post(`/rides/request/${data._id}/messages`, { text: 'secret words' });
  await settle();

  assert.deepEqual(s.seen, [], 'a stranger hears nothing');
  assert.ok(d.seen.some(([e]) => e === 'ride_requests_changed'));
  for (const socket of [d, p]) {
    assert.ok(socket.seen.some(([e, x]) => e === 'ride_updated' && x.id === data._id));
    assert.ok(socket.seen.some(([e, x]) => e === 'message' && x.rideId === data._id));
  }
  assert.doesNotMatch(JSON.stringify([d.seen, p.seen]), /Pin|phone|secret|spoofed/i);
});

test('blocking a user cuts their live connection, and SOS reaches admins only', async () => {
  const [admin, user, other] = [await makeAdmin(), await makeUser(), await makeUser()];
  const [a, u, o] = await Promise.all([open(admin.token), open(user.token), open(other.token)]);
  await user.post('/emergency/sos', { location: 'gate 2' });
  await settle();
  assert.ok(a.seen.some(([e]) => e === 'sos_alert'));
  assert.deepEqual(o.seen, []);

  const closed = once(u, 'disconnect');
  await admin.put(`/admin/users/${user.id}/block`);
  await closed;
  await assert.rejects(open(user.token), /Unauthorized/);
});
