// client/src/components/ProtectedRoute.jsx
// Decides which pages to show. This is only for convenience: the API checks
// every permission again on its own.

import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useSession } from '../utils/session';

const ProtectedRoute = ({ allowedRoles, allowedModes }) => {
  const { user, mode } = useSession();
  const isAdminPage = useLocation().pathname.startsWith('/admin');
  const loginPage = isAdminPage ? '/admin/login' : '/login';

  if (!user) return <Navigate to={loginPage} replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to={isAdminPage ? loginPage : '/'} replace />;
  if (allowedModes && !allowedModes.includes(mode)) return <Navigate to="/" replace />;
  return <Outlet />;
};

export default ProtectedRoute;
