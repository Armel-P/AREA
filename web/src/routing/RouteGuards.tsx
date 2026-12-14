import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { HomePage } from '../pages/HomePage';

function AppLoading() {
  return <main className="page-message" role="status">Loading AREA...</main>;
}

function GuestRoute({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (!auth.initialized) return <AppLoading />;
  return auth.user ? <Navigate to="/dashboard" replace /> : children;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (!auth.initialized) return <AppLoading />;
  return auth.user
    ? children
    : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function HomeRoute() {
  const auth = useAuth();
  if (!auth.initialized) return <AppLoading />;
  return auth.user ? <Navigate to="/dashboard" replace /> : <HomePage />;
}

export { AppLoading, GuestRoute, ProtectedRoute, HomeRoute };