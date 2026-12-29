import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import MainLayout from './components/MainLayout';
import Toaster from './components/Toaster';
import { useSession } from './utils/session';

// --- Lazy Load Pages ---
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const AdminLogin = lazy(() => import('./pages/AdminLogin'));
const HomePage = lazy(() => import('./pages/HomePage'));

const UserDashboard = lazy(() => import('./pages/UserDashboard'));
const BecomeDriverPage = lazy(() => import('./pages/BecomeDriverPage'));
const RideFarePage = lazy(() => import('./pages/RideFarePage'));
const MyRidesPage = lazy(() => import('./pages/MyRidesPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));

const DriverDashboard = lazy(() => import('./pages/DriverDashboard'));
const CreateRidePage = lazy(() => import('./pages/CreateRidePage'));

const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));

// Loading Component
const LoadingFallback = () => (
  <div className="flex items-center justify-center min-h-screen bg-surface-50">
    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600"></div>
  </div>
);

// Visitors see the home page. Everyone else goes to their own dashboard.
const Start = () => {
  const { user, mode } = useSession();
  if (!user) return <HomePage />;
  if (user.role === 'ADMIN') return <Navigate to="/admin/dashboard" replace />;
  return <Navigate to={mode === 'DRIVER' ? '/driver/dashboard' : '/dashboard'} replace />;
};

function App() {
  return (
    <BrowserRouter>
      <Toaster />
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
          {/* --- Public Routes --- */}
          <Route path="/" element={<Start />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin/login" element={<AdminLogin />} />
          <Route path="/register" element={<RegisterPage />} />

          {/* --- Protected Routes (wrapped in MainLayout) --- */}
          <Route element={<ProtectedRoute allowedRoles={['USER', 'ADMIN']} />}>
            <Route element={<MainLayout />}>
              <Route path="/profile" element={<ProfilePage />} />

              <Route element={<ProtectedRoute allowedRoles={['USER']} />}>
                {/* PASSENGER MODE */}
                <Route element={<ProtectedRoute allowedModes={['PASSENGER']} />}>
                  <Route path="/dashboard" element={<UserDashboard />} />
                  <Route path="/become-rider" element={<BecomeDriverPage />} />
                  <Route path="/fare" element={<RideFarePage />} />
                  <Route path="/my-rides" element={<MyRidesPage />} />
                </Route>

                {/* DRIVER MODE */}
                <Route element={<ProtectedRoute allowedModes={['DRIVER']} />}>
                  <Route path="/driver/dashboard" element={<DriverDashboard />} />
                  <Route path="/rider/create-ride" element={<CreateRidePage />} />
                </Route>
              </Route>
            </Route>
          </Route>

          {/* ADMIN ROUTES - Separate Layout */}
          <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
          </Route>

          {/* Old and unknown addresses (chat now opens inside the ride itself) */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
