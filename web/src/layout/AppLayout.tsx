import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useDashboardUi } from '../dashboard/DashboardUiContext';
import { AuthPage } from '../pages/AuthPage';
import { DashboardPage } from '../dashboard/DashboardPage';
import { HomeRoute } from '../routing/RouteGuards';
import { ProfilePage } from '../pages/ProfilePage';
import { GuestRoute, ProtectedRoute } from '../routing/RouteGuards';

type Theme = 'dark' | 'light' | 'kermit' | 'go';
const themes: Theme[] = ['dark', 'light', 'kermit', 'go'];

function AppLayout() {
  const auth = useAuth();
  const ui = useDashboardUi();
  const location = useLocation();
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem('theme');
      return themes.includes(saved as Theme) ? (saved as Theme) : 'dark';
    } catch {
      return 'dark';
    }
  });
  const isDashboard = location.pathname === '/dashboard' || location.pathname === '/demo';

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

  useEffect(() => {
    ui.setAddOpen(false);
  }, [location.pathname]);

  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/">AREA</Link>
        <div className="actions">
          {isDashboard && (
            <button className="btn" type="button" onClick={() => ui.setAddOpen(true)}>
              + Add widget
            </button>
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
        <Route path="/demo" element={<DashboardPage freeMode />} />
        <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export { AppLayout };