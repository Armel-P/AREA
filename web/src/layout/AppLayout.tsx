import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { AuthPage } from '../pages/AuthPage';
import { HomeRoute } from '../routing/RouteGuards';
import { ProfilePage } from '../pages/ProfilePage';
import { AppLoading, GuestRoute, ProtectedRoute } from '../routing/RouteGuards';

type Theme = 'dark' | 'light' | 'kermit' | 'go';
const themes: Theme[] = ['dark', 'light', 'kermit', 'go'];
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
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem('theme');
      return themes.includes(saved as Theme) ? (saved as Theme) : 'dark';
    } catch {
      return 'dark';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
    } catch {
      // Theme persistence is optional when storage is unavailable.
    }
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon) icon.href = theme === 'kermit' ? 'kermit.ico' : 'dashboard.ico';
  }, [theme]);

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
          <div className="theme-selector">
            <select
              aria-label="Select theme"
              value={theme}
              onChange={(event) => setTheme(event.target.value as Theme)}
            >
              <option value="dark">Dark</option>
              <option value="light">Light</option>
              <option value="kermit">Kermit</option>
              <option value="go">Go</option>
            </select>
          </div>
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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export { AppLayout };