// api/index.js
// Vercel imports this file and uses the exported app.
// Running it directly (npm start / npm run dev) starts a normal server with live sockets.

const http = require('http');
const app = require('./app');
const config = require('./config');
const connectDB = require('./db');
const realtime = require('./realtime');

async function start() {
  const problems = config.problems();
  if (problems.length) {
    console.error(`Cannot start: ${problems.join('; ')}. See api/.env.example.`);
    process.exit(1);
  }

  const server = http.createServer(app);
  realtime.attach(server);

  try {
    await connectDB();
    console.log('MongoDB connected');
  } catch (err) {
    // Keep running: every request retries the connection.
    console.error('MongoDB connection failed:', err.message);
  }

  server.listen(config.port, () => console.log(`Server running on port ${config.port}`));
}

if (require.main === module) start();

module.exports = app;
