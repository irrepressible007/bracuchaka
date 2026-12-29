// api/middleware/validate.js
// Checks request input against a zod schema and exposes the clean result on
// req.valid. Unknown fields are dropped, and objects can never reach a query
// where text is expected, which is what stops NoSQL operator injection.

const { z } = require('zod');

const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      return res.status(400).json({ message: result.error.issues[0].message });
    }
    req.valid[part] = result.data;
  }
  next();
};

const text = (label, max, min = 1) =>
  z.string({ error: `${label} is required` })
    .trim()
    .min(min, min > 1 ? `${label} must be at least ${min} characters` : `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

const objectId = z.string({ error: 'Invalid id' }).regex(/^[a-f\d]{24}$/i, 'Invalid id');

// bcrypt ignores everything after 72 bytes, so longer passwords are refused
// rather than silently cut short.
const password = (min = 8) =>
  z.string({ error: 'Password is required' })
    .min(min, `Password must be at least ${min} characters`)
    .refine((p) => Buffer.byteLength(p) <= 72, 'Password is too long (72 characters maximum)');

const phone = z.string().trim().regex(/^\+?\d[\d\s-]{6,18}$/, 'Please enter a valid phone number');

const idParams = (...names) => z.object(Object.fromEntries(names.map((n) => [n, objectId])));

module.exports = { validate, text, objectId, password, phone, idParams, z };
