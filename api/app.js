// api/app.js
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const connectDB = require('./db');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();

if (config.trustProxy) app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({ origin: config.clientOrigins, methods: ['GET', 'POST', 'PUT', 'DELETE'] }));
app.use(express.json({ limit: '50kb' }));

app.get('/api', (req, res) => res.json({ message: 'Hello from BRACU-CHAKA API!' }));

// Make sure we are configured and connected before any route runs.
app.use('/api', async (req, res, next) => {
  const problems = config.problems();
  if (problems.length) {
    console.error('CONFIG_ERROR:', problems.join('; '));
    return res.status(503).json({ message: 'The server is not configured correctly.' });
  }
  try {
    await connectDB();
  } catch (err) {
    console.error('DB_CONNECT_ERROR:', err.message);
    return res.status(503).json({ message: 'The database is unavailable. Please try again shortly.' });
  }
  next();
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/vehicles', require('./routes/vehicles'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/support', require('./routes/support'));
app.use('/api/rides', require('./routes/rides'));
app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/emergency', require('./routes/emergency'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
