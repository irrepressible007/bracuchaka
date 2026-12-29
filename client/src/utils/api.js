// client/src/utils/api.js
// Every request goes through this client, so the login token is always attached.

import axios from 'axios';
import { API_URL } from '../config';
import { clearSession, getSession } from './session';

const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((request) => {
  const { token } = getSession();
  if (token) request.headers['x-auth-token'] = token;
  return request;
});

// 401 means the session is over (expired, password changed or account blocked).
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && getSession().token) {
      const wasAdmin = getSession().user.role === 'ADMIN';
      clearSession();
      window.location.assign(wasAdmin ? '/admin/login' : '/login');
    }
    return Promise.reject(error);
  }
);

export const errorMessage = (err, fallback = 'Something went wrong. Please try again.') =>
  err.response?.data?.message || (err.request && !err.response ? 'No connection to the server. Please check your internet.' : fallback);

export default api;
