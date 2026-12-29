import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import LandingPage from './pages/LandingPage';
import { LoginPage, PassengerRegisterPage, DriverRegisterPage } from './pages/AuthPages';
import PassengerPortal from './pages/passenger/PassengerPortal';
import DriverPortal from './pages/driver/DriverPortal';
import PolicePortal from './pages/police/PolicePortal';
import { LoadingSpinner } from './components/UI';

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner label="Verifying session..." />;
  if (!user) {
    if (allowedRoles.includes('passenger')) return <Navigate to="/login/passenger" replace />;
    if (allowedRoles.includes('driver')) return <Navigate to="/login/driver" replace />;
    return <Navigate to="/login/police" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    const fallback = user.role === 'passenger' ? '/passenger' : user.role === 'driver' ? '/driver' : '/police';
    return <Navigate to={fallback} replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login/passenger" element={<LoginPage portal="passenger" />} />
          <Route path="/register/passenger" element={<PassengerRegisterPage />} />
          <Route path="/login/driver" element={<LoginPage portal="driver" />} />
          <Route path="/register/driver" element={<DriverRegisterPage />} />
          <Route path="/login/police" element={<LoginPage portal="police" />} />

          <Route
            path="/passenger/*"
            element={
              <ProtectedRoute allowedRoles={['passenger']}>
                <PassengerPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/driver/*"
            element={
              <ProtectedRoute allowedRoles={['driver']}>
                <DriverPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/police/*"
            element={
              <ProtectedRoute allowedRoles={['police', 'admin']}>
                <PolicePortal />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
