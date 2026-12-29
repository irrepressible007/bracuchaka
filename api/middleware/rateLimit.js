// api/middleware/rateLimit.js
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const RateLimit = require('../models/RateLimit');

// Counters live in MongoDB rather than in memory, because on serverless hosts
// each instance has its own memory and an in-memory limit barely limits anything.
class MongoStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.localKeys = false;
  }

  init({ windowMs }) {
    this.windowMs = windowMs;
  }

  async increment(key) {
    const now = new Date();
    const expired = { $lte: [{ $ifNull: ['$resetAt', new Date(0)] }, now] };
    const bump = () => RateLimit.findOneAndUpdate(
      { _id: this.prefix + key },
      [{
        $set: {
          hits: { $cond: [expired, 1, { $add: ['$hits', 1] }] },
          resetAt: { $cond: [expired, new Date(now.getTime() + this.windowMs), '$resetAt'] },
        },
      }],
      { upsert: true, returnDocument: 'after', updatePipeline: true }
    ).lean();

    // Two first-ever hits can race to insert the same key; the loser retries.
    const doc = await bump().catch((err) => {
      if (err.code === 11000) return bump();
      throw err;
    });
    return { totalHits: doc.hits, resetTime: doc.resetAt };
  }

  async decrement(key) {
    await RateLimit.updateOne({ _id: this.prefix + key, hits: { $gt: 0 } }, { $inc: { hits: -1 } });
  }

  async resetKey(key) {
    await RateLimit.deleteOne({ _id: this.prefix + key });
  }
}

const byIp = (req) => ipKeyGenerator(req.ip);
const byUser = (req) => req.user.id;

const limiter = ({ name, minutes, limit, message, keyGenerator = byIp, ...rest }) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    keyGenerator,
    store: new MongoStore(`${name}:`),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message },
    ...rest,
  });

const tooMany = 'Too many attempts. Please wait a few minutes and try again.';

module.exports = {
  // Failed logins for one account from one address.
  loginByAccount: limiter({
    name: 'login', minutes: 15, limit: 8, message: tooMany, skipSuccessfulRequests: true,
    keyGenerator: (req) => `${byIp(req)}|${String(req.body?.email).toLowerCase().slice(0, 120)}`,
  }),
  // Failed logins across all accounts. Generous, because a whole campus can
  // share one public IP address.
  loginByIp: limiter({ name: 'login-ip', minutes: 15, limit: 100, message: tooMany, skipSuccessfulRequests: true }),
  register: limiter({ name: 'register', minutes: 60, limit: 60, message: tooMany }),
  password: limiter({ name: 'password', minutes: 15, limit: 8, message: tooMany, keyGenerator: byUser }),
  support: limiter({ name: 'support', minutes: 60, limit: 20, message: 'You have sent a lot of reports. Please try again later.', keyGenerator: byUser }),
  requests: limiter({ name: 'requests', minutes: 60, limit: 40, message: 'Too many ride requests. Please try again later.', keyGenerator: byUser }),
  chat: limiter({ name: 'chat', minutes: 1, limit: 40, message: 'You are sending messages too quickly.', keyGenerator: byUser }),
};
