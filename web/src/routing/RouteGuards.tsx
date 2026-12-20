import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { HomePage } from '../pages/HomePage';
import type { UserInfo } from '../types';

function homePath(user: UserInfo) {
  return user.admin_level ? '/admin' : '/dashboard';
}

function AppLoading() {
  return <main className="page-message" role="status">Loading AREA...</main>;
}

function GuestRoute({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (!auth.initialized) return <AppLoading />;
  return auth.user ? <Navigate to={homePath(auth.user)} replace /> : children;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const location = useLocation();
  if (!auth.initialized) return <AppLoading />;
  return auth.user
    ? children
    : <Navigate to="/login" replace state={{ from: location.pathname }} />;
}

function AdminRoute({ children }: { children: ReactNode }) {
  const auth = useAuth();
  return (
    <ProtectedRoute>
      {auth.user?.admin_level ? children : <Navigate to="/dashboard" replace />}
    </ProtectedRoute>
  );
}

function HomeRoute() {
  const auth = useAuth();
  if (!auth.initialized) return <AppLoading />;
  return auth.user ? <Navigate to={homePath(auth.user)} replace /> : <HomePage />;
}

export { AppLoading, GuestRoute, ProtectedRoute, AdminRoute, HomeRoute };
