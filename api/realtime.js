// api/realtime.js
// Live updates over Socket.IO. Every socket must present a valid login token,
// and only joins rooms chosen by the server. Clients cannot pick a room.
//
// Events are deliberately small ("something changed"). Clients re-fetch over the
// REST API, which applies the access rules, so private data never leaks here.
// On serverless hosts (Vercel) no socket ever connects and the client polls.

const { Server } = require('socket.io');
const config = require('./config');
const { resolveUser } = require('./middleware/auth');

let io = null;
const userRoom = (id) => `user:${id}`;

function attach(server) {
  io = new Server(server, {
    cors: { origin: config.clientOrigins, methods: ['GET', 'POST'] },
    maxHttpBufferSize: 10_000,
  });

  io.use(async (socket, next) => {
    try {
      const user = await resolveUser(socket.handshake.auth?.token);
      if (!user) return next(new Error('Unauthorized'));
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { id, role, isRider } = socket.data.user;
    socket.join(userRoom(id));
    if (isRider) socket.join('drivers');
    if (role === 'ADMIN') socket.join('admins');
  });

  return io;
}

const toUsers = (ids, event, payload) => {
  const rooms = ids.filter(Boolean).map((id) => userRoom(id));
  if (io && rooms.length) io.to(rooms).emit(event, payload);
};

module.exports = {
  attach,
  toUsers,
  toDrivers: (event, payload) => io?.to('drivers').emit(event, payload),
  toAdmins: (event, payload) => io?.to('admins').emit(event, payload),
  addDriver: (id) => io?.in(userRoom(id)).socketsJoin('drivers'),
  disconnectUser: (id) => io?.in(userRoom(id)).disconnectSockets(true),
};
