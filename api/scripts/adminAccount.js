// Shared by create_first_admin.js and reset_admin_password.js.
//
// The password is taken from the ADMIN_PASSWORD environment variable. When that
// is not set, a strong random one is generated and shown once. It is never
// stored in the code: this repository is public.

const { randomBytes } = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const config = require('../config');
const connectDB = require('../db');
const User = require('../models/User');

async function setAdmin({ username = 'admin@bracu-chaka', allowExisting }) {
    if (!config.mongoUri) throw new Error('MONGO_URI is not set. See api/.env.example.');
    const chosen = process.env.ADMIN_PASSWORD;
    if (chosen && chosen.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters.');
    const password = chosen || randomBytes(15).toString('base64url');

    await connectDB();
    const email = username.trim().toLowerCase();
    let user = await User.findOne({ email }).select('+tokenVersion');
    if (user && !allowExisting) throw new Error(`"${email}" already exists. Use: npm run admin:reset`);

    user ??= new User({ name: 'Super Admin', email });
    user.role = 'ADMIN';
    user.isBlocked = false;
    user.password = await bcrypt.hash(password, 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1; // signs out every existing session
    await user.save();

    console.log(`Admin "${email}" is ready.`);
    if (!chosen) console.log(`Password (shown only once): ${password}`);
}

// Runs the command-line script: node <script> [username]
function run(options) {
    setAdmin({ ...options, username: process.argv[2] })
        .catch((err) => {
            console.error('ERROR:', err.message);
            process.exitCode = 1;
        })
        .finally(() => mongoose.disconnect());
}

module.exports = { setAdmin, run };
