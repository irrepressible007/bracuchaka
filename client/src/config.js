// client/src/config.js
// The API is served from the same address as the site: Vercel routes /api to it
// in production, and the Vite dev server forwards it (see vite.config.js).
// Set VITE_API_URL / VITE_SOCKET_URL only when the API runs on another domain.

export const API_URL = import.meta.env.VITE_API_URL || '/api';
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;
