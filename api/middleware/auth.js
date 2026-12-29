// api/middleware/auth.js
const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');

const signToken = (user) =>
  jwt.sign(
    { user: { id: user.id, role: user.role }, v: user.tokenVersion || 0 },
    config.jwtSecret,
    { expiresIn: '7d', algorithm: 'HS256' }
  );

// Turns a token into the *current* user, or null. The account is read from the
// database every time, so blocking, deleting, demoting or changing a password
// takes effect immediately instead of when the token expires.
async function resolveUser(token) {
  if (!token || typeof token !== 'string') return null;

  let decoded;
  try {
    decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }

  const user = await User.findById(decoded.user?.id)
    .select('name role isRider isBlocked tokenVersion blockedUsers')
    .lean();
  if (!user || user.isBlocked || (user.tokenVersion || 0) !== (decoded.v || 0)) return null;

  return {
    id: user._id.toString(),
    name: user.name,
    role: user.role,
    isRider: user.isRider,
    blockedUsers: user.blockedUsers || [],
  };
}

const readToken = (req) =>
  req.get('x-auth-token') || (req.get('authorization') || '').replace(/^Bearer\s+/i, '');

async function auth(req, res, next) {
  const user = await resolveUser(readToken(req));
  if (!user) return res.status(401).json({ message: 'Please log in again.' });
  req.user = user;
  next();
}

const authorize = (roles) => (req, res, next) =>
  roles.includes(req.user.role)
    ? next()
    : res.status(403).json({ message: 'You do not have permission to do that.' });

// Drivers are normal users whose vehicle has been approved by an admin.
const requireDriver = (req, res, next) =>
  req.user.role === 'USER' && req.user.isRider
    ? next()
    : res.status(403).json({ message: 'Only approved drivers can do that.' });

module.exports = { auth, authorize, requireDriver, resolveUser, signToken };
