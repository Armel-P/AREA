import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { AdminPage } from '../pages/AdminPage';
import { AuthPage } from '../pages/AuthPage';
import { HomeRoute } from '../routing/RouteGuards';
import { ProfilePage } from '../pages/ProfilePage';
import { AdminRoute, AppLoading, GuestRoute, ProtectedRoute } from '../routing/RouteGuards';

type Theme = 'dark' | 'light' | 'kermit' | 'go';

const startupTheme = (['kermit', 'go'] as const).find(
  (name) => name === import.meta.env.VITE_THEME,
);

const pageTitles: Record<string, string> = {
  '/login': 'Log in',
  '/register': 'Create account',
  '/demo': 'Demo',
  '/dashboard': 'Dashboard',
  '/actions': 'Workflows',
  '/services': 'Services',
  '/profile': 'Profile',
  '/admin': 'Administration',
};

const ActionsPage = lazy(() => import('../pages/ActionsPage').then(({ ActionsPage: page }) => ({
  default: page,
})));
const ServicesPage = lazy(() => import('../pages/ServicesPage').then(({ ServicesPage: page }) => ({
  default: page,
})));

function WorkflowPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <ActionsPage />
    </Suspense>
  );
}

function ServiceCatalogPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <ServicesPage />
    </Suspense>
  );
}

function AppLayout() {
  const auth = useAuth();
  const { pathname } = useLocation();
  const [theme, setTheme] = useState<Theme>(() => {
    if (startupTheme) return startupTheme;
    try {
      return localStorage.getItem('theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const nextTheme = theme === 'dark' ? startupTheme ?? 'light' : 'dark';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      if (!startupTheme) localStorage.setItem('theme', theme);
    } catch {
    }
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon) icon.href = theme === 'kermit' ? 'kermit.ico' : 'dashboard.ico';
  }, [theme]);

  useEffect(() => {
    const title = pageTitles[pathname];
    document.title = title ? `${title} - AREA` : 'AREA';
  }, [pathname]);

  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/">AREA</Link>
        <div className="actions">
          {auth.user && (
            <>
              <Link className="actions-nav-link" to="/actions">Workflows</Link>
              <Link className="actions-nav-link" to="/services">Services</Link>
            </>
          )}
          <button
            type="button"
            role="switch"
            className="theme-toggle"
            aria-checked={theme === 'dark'}
            aria-label="Dark theme"
            title={`Switch to ${nextTheme} theme`}
            onClick={() => setTheme(nextTheme)}
          >
            <svg className="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4.5" />
              <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
            </svg>
            <span className="theme-track"><span className="theme-thumb" /></span>
            <svg className="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 15.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 8.5 11.5z" />
              <path d="M17.5 3v4M15.5 5h4M20.5 9v2M19.5 10h2" />
            </svg>
          </button>
          {auth.user?.admin_level && <Link to="/admin" className="admin-link">Admin</Link>}
          {auth.user && (
            <Link to="/profile" className="account">
              <span className="avatar">{auth.user.name[0] ?? '?'}</span>
              <span>{auth.user.name}</span>
            </Link>
          )}
        </div>
      </header>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/login" element={<GuestRoute><AuthPage mode="login" /></GuestRoute>} />
        <Route path="/register" element={<GuestRoute><AuthPage mode="register" /></GuestRoute>} />
        <Route path="/demo" element={<Navigate to="/actions" replace />} />
        <Route
          path="/dashboard"
          element={<ProtectedRoute><Navigate to="/actions" replace /></ProtectedRoute>}
        />
        <Route path="/actions" element={<ProtectedRoute><WorkflowPage /></ProtectedRoute>} />
        <Route path="/services" element={<ProtectedRoute><ServiceCatalogPage /></ProtectedRoute>} />
        <Route path="/service" element={<Navigate to="/services" replace />} />
        <Route path="/widgets" element={<Navigate to="/services" replace />} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/admin" element={<AdminRoute><AdminPage /></AdminRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export { AppLayout };
