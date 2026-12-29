const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { useDatabase, makeUser, makeAdmin, anonymous, PASSWORD } = require('./helpers');
const User = require('../models/User');
const bcrypt = require('bcryptjs');

useDatabase();
const register = (body) => anonymous().post('/api/auth/register').send(body);
const login = (body) => anonymous().post('/api/auth/login').send(body);

test('registers, logs in ignoring email case, and never returns the password hash', async () => {
  const created = await register({ name: 'Rahim', email: 'Rahim@g.bracu.ac.bd', password: 'longenough', phone: '01711111111' });
  assert.equal(created.status, 201);
  const session = await login({ email: 'RAHIM@g.bracu.ac.bd', password: 'longenough' });
  assert.equal(session.status, 200);
  for (const path of ['/users/me', '/profile/me']) {
    const me = await anonymous().get(`/api${path}`).set('Authorization', `Bearer ${session.body.token}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.email, 'rahim@g.bracu.ac.bd');
    assert.doesNotMatch(JSON.stringify(me.body), /password|\$2[aby]\$|tokenVersion/);
  }
});

test('refuses bad registrations', async () => {
  const good = { name: 'Karim', email: 'karim@bracu.ac.bd', password: 'longenough' };
  for (const bad of [
    { email: 'karim@gmail.com' }, { email: 'x@evil.com, y@bracu.ac.bd' }, { email: 'a@evilbracu.ac.bd' },
    { password: 'short' }, { password: 'a'.repeat(73) }, { name: '' }, { phone: 'abc' }, { email: { $gt: '' } },
  ]) {
    const res = await register({ ...good, ...bad });
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.ok(res.body.message);
  }
});

test('a caller cannot make themselves an admin or a driver while registering', async () => {
  const res = await register({ name: 'Mallory', email: 'mallory@bracu.ac.bd', password: 'longenough', role: 'ADMIN', isRider: true });
  assert.equal(res.status, 201);
  const user = await User.findOne({ email: 'mallory@bracu.ac.bd' });
  assert.equal(user.role, 'USER');
  assert.equal(user.isRider, false);
});

test('NoSQL operators cannot be used to log in', async () => {
  await makeUser();
  assert.equal((await login({ email: { $ne: null }, password: PASSWORD })).status, 400);
  assert.equal((await login({ email: { $regex: '.*' }, password: PASSWORD })).status, 400);
});

test('an unknown email and a wrong password look the same', async () => {
  const user = await makeUser();
  const wrong = await login({ email: user.email, password: 'nope-nope' });
  const unknown = await login({ email: 'nobody@bracu.ac.bd', password: 'nope-nope' });
  assert.deepEqual([wrong.status, wrong.body], [unknown.status, unknown.body]);
});

test('repeated wrong passwords are rate limited, even when sent all at once', async () => {
  const user = await makeUser();
  const results = await Promise.all(Array.from({ length: 14 }, () => login({ email: user.email, password: 'wrong-guess' })));
  assert.equal(results.filter((r) => r.status === 400).length, 8);
  assert.equal(results.filter((r) => r.status === 429).length, 6);
  assert.equal((await login({ email: user.email, password: PASSWORD })).status, 429);
  const other = await makeUser();
  assert.equal((await login({ email: other.email, password: PASSWORD })).status, 200, 'other accounts are unaffected');
});

test('rejects missing, forged, unsigned and foreign tokens', async () => {
  const user = await makeUser();
  const payload = { user: { id: user.id, role: 'ADMIN' } };
  const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.`;
  for (const token of ['', 'junk', jwt.sign(payload, 'another-secret'), none]) {
    assert.equal((await anonymous().get('/api/users/me').set('x-auth-token', token)).status, 401);
  }
  // Correctly signed, but the role claim is a lie: the database decides.
  const lying = jwt.sign(payload, process.env.JWT_SECRET);
  assert.equal((await anonymous().get('/api/admin/users').set('x-auth-token', lying)).status, 403);
});

test('changing the password signs out old sessions', async () => {
  const user = await makeUser();
  assert.equal((await user.post('/auth/change-password', { currentPassword: 'wrong', newPassword: 'brand-new-pass' })).status, 400);
  const res = await user.post('/auth/change-password', { currentPassword: PASSWORD, newPassword: 'brand-new-pass' });
  assert.equal(res.status, 200);
  assert.equal((await user.get('/users/me')).status, 401, 'old token stops working');
  assert.equal((await anonymous().get('/api/users/me').set('x-auth-token', res.body.token)).status, 200);
  assert.equal((await login({ email: user.email, password: 'brand-new-pass' })).status, 200);
});

test('the admin password published in the repository no longer works', async () => {
  const admin = await makeAdmin();
  await User.updateOne({ _id: admin.id }, { password: await bcrypt.hash('admin1234@', 4) });
  assert.equal((await login({ email: admin.email, password: 'admin1234@' })).status, 403);
});

test('unknown routes and malformed JSON get clean JSON errors', async () => {
  const missing = await anonymous().get('/api/nope');
  assert.equal(missing.status, 404);
  const broken = await anonymous().post('/api/auth/login').set('Content-Type', 'application/json').send('{oops');
  assert.equal(broken.status, 400);
  assert.ok(missing.body.message && broken.body.message);
});
