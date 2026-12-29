// client/src/utils/live.js
// Live updates. The server only says "something changed", and the page then
// loads the new data itself. Where sockets are not available (for example on
// Vercel) the same refresh simply runs on a timer, so every feature still works.

import { useEffect, useRef } from 'react';
import io from 'socket.io-client';
import { SOCKET_URL } from '../config';
import { getSession } from './session';

let socket = null;
let socketToken = null;
let users = 0;

function acquire() {
  users += 1;
  // Never keep listening as the previous person after someone else logs in.
  const { token } = getSession();
  if (socket && socketToken !== token) {
    socket.disconnect();
    socket = null;
  }
  socketToken = token;
  socket ??= io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnectionAttempts: 5,
  });
  return socket;
}

function release() {
  users -= 1;
  // Wait a moment, so that moving between pages does not reconnect every time.
  setTimeout(() => {
    if (users === 0 && socket) {
      socket.disconnect();
      socket = null;
    }
  }, 1000);
}

// Runs refresh() now, when any of the events arrives, and every pollMs while
// there is no live connection (six times less often while there is one).
export function useLive(events, refresh, pollMs = 5000) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });

  const names = events.join(',');
  useEffect(() => {
    const run = () => latest.current();
    const connection = acquire();
    const all = ['connect', ...names.split(',')];
    all.forEach((name) => connection.on(name, run));

    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      if (!document.hidden && (!connection.connected || ticks % 6 === 0)) run();
    }, pollMs);

    run();
    return () => {
      all.forEach((name) => connection.off(name, run));
      clearInterval(timer);
      release();
    };
  }, [names, pollMs]);
}
