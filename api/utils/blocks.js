const User = require('../models/User');

// Everyone this user should never be matched with, in either direction.
async function blockedIds(user) {
  const blockedMe = await User.find({ blockedUsers: user.id }).distinct('_id');
  return [...user.blockedUsers, ...blockedMe];
}

module.exports = { blockedIds };
