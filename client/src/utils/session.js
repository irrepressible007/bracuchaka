// client/src/utils/session.js
// The one place that reads and writes the login session in localStorage.

import { useSyncExternalStore } from 'react';

const listeners = new Set();
const changed = () => listeners.forEach((listener) => listener());

let cache = { key: null, value: null };

// Returns { token, user, mode }. A damaged or half-missing session counts as
// logged out, instead of crashing the page.
export function getSession() {
  const token = localStorage.getItem('token');
  const rawUser = localStorage.getItem('user');
  const rawMode = localStorage.getItem('activeMode');
  const key = `${token}|${rawUser}|${rawMode}`;
  if (cache.key !== key) {
    let user = null;
    try {
      user = JSON.parse(rawUser);
    } catch {
      // handled below: no user means no session
    }
    const mode = rawMode === 'DRIVER' && user?.isRider ? 'DRIVER' : 'PASSENGER';
    cache = { key, value: token && user ? { token, user, mode } : { token: null, user: null, mode } };
  }
  return cache.value;
}

export function saveSession({ token, user }, mode = 'PASSENGER') {
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
  localStorage.setItem('activeMode', mode);
  changed();
}

export function updateUser(changes) {
  const { user } = getSession();
  if (!user) return;
  localStorage.setItem('user', JSON.stringify({ ...user, ...changes }));
  changed();
}

export function setMode(mode) {
  localStorage.setItem('activeMode', mode);
  changed();
}

export function clearSession() {
  ['token', 'user', 'activeMode'].forEach((key) => localStorage.removeItem(key));
  changed();
}

function subscribe(listener) {
  listeners.add(listener);
  window.addEventListener('storage', listener); // changes made in other tabs
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

// Re-renders the component whenever the session changes.
export const useSession = () => useSyncExternalStore(subscribe, getSession);
