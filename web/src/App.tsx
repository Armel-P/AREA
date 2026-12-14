import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { GridStack, type GridItemHTMLElement } from 'gridstack';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { ApiError, apiRequest, errorMessage } from './api';
import {
  ALL_SERVICES,
  ALL_WIDGETS,
  FREE_SERVICES,
  FREE_WIDGETS,
} from './widgetRegistry';
import type {
  AuthResponse,
  CurrentWeather,
  DailyForecast,
  ParamDefinition,
  ServiceDefinition,
  SoundCloudPlaylistData,
  UserInfo,
  WidgetDefinition,
  WidgetInstance,
} from './types';

interface AuthContextValue {
  user: UserInfo | null;
  token: string | null;
  initialized: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  disconnect: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  clearSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return context;
}

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  const applyAuth = useCallback((response: AuthResponse) => {
    setToken(response.access_token);
    setUser(response.user);
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<AuthResponse>('/api/auth/get_jwt', {
      method: 'POST',
      body: JSON.stringify({}),
    })
      .then((response) => {
        if (active) applyAuth(response);
      })
      .catch(() => {
        if (active) {
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setInitialized(true);
      });

    return () => {
      active = false;
    };
  }, [applyAuth]);

  const clearSession = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await apiRequest<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ mail: email, password }),
      });
      applyAuth(response);
    },
    [applyAuth],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      await apiRequest('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ mail: email, name, password }),
      });
    },
    [],
  );

  const disconnect = useCallback(async () => {
    await apiRequest('/api/auth/disconnect', {
      method: 'POST',
      body: JSON.stringify({}),
    }, token);
    clearSession();
  }, [clearSession, token]);

  const deleteAccount = useCallback(async () => {
    await apiRequest('/api/user/delete', {
      method: 'POST',
      body: JSON.stringify({}),
    }, token);
    clearSession();
  }, [clearSession, token]);

  const value = useMemo(
    () => ({
      user,
      token,
      initialized,
      login,
      register,
      disconnect,
      deleteAccount,
      clearSession,
    }),
    [user, token, initialized, login, register, disconnect, deleteAccount, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

interface DashboardUiContextValue {
  addOpen: boolean;
  setAddOpen: (open: boolean) => void;
}

const DashboardUiContext = createContext<DashboardUiContextValue | null>(null);

function useDashboardUi(): DashboardUiContextValue {
  const context = useContext(DashboardUiContext);
  if (!context) {
    throw new Error('useDashboardUi must be used inside DashboardUiProvider.');
  }
  return context;
}

function DashboardUiProvider({ children }: { children: ReactNode }) {
  const [addOpen, setAddOpen] = useState(false);
  const value = useMemo(() => ({ addOpen, setAddOpen }), [addOpen]);
  return (
    <DashboardUiContext.Provider value={value}>
      {children}
    </DashboardUiContext.Provider>
  );
}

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

function HomePage() {
  return (
    <main className="home">
      <section className="hero">
        <p className="eyebrow">YOUR DASHBOARD</p>
        <h1>Everything you need,<strong>in one place.</strong></h1>
        <p className="hero-description">
          Manage your projects, monitor your data, and keep everything organized
          from a simple and powerful dashboard.
        </p>
        <div className="hero-actions">
          <Link className="btn btn-primary" to="/register">Get Started</Link>
          <Link className="sign-in-link" to="/login">Already have an account? Sign In -&gt;</Link>
        </div>
      </section>
      <section className="feature feature-main">
        <div className="feature-content">
          <p className="eyebrow">TRY IT OUT</p>
          <h2>Everything at a glance.</h2>
          <p>
            Get a clear overview of what&apos;s happening and access the
            information you need without digging through endless pages.
          </p>
          <Link className="text-link" to="/demo">Explore the dashboard -&gt;</Link>
        </div>
        <div className="product-preview single-preview">
          <img src="/img_0.png" alt="Dashboard preview" />
        </div>
      </section>
      <section className="feature feature-showcase">
        <div className="feature-content">
          <p className="eyebrow">SEE IT IN ACTION</p>
          <h2>Built to make things simpler.</h2>
          <p>
            A clean interface designed to give you the information you need,
            exactly when you need it.
          </p>
        </div>
        <div className="showcase">
          <div className="screenshots">
            <img className="product-image image-one" src="/img_1.png" alt="Dashboard screenshot" />
            <img className="product-image image-two" src="/img_2.png" alt="Dashboard screenshot" />
            <img className="product-image image-three" src="/img_3.png" alt="Dashboard screenshot" />
          </div>
        </div>
      </section>
      <section className="final-cta">
        <p className="eyebrow">READY?</p>
        <h2>Give it a try.</h2>
        <p>Start exploring your dashboard today.</p>
        <div className="actions">
          <Link className="btn btn-primary" to="/demo">Try it now — no account needed</Link>
          <Link className="btn btn-primary" to="/register">Get Started</Link>
        </div>
      </section>
    </main>
  );
}

interface AuthPageProps {
  mode: 'login' | 'register';
}

function AuthPage({ mode }: AuthPageProps) {
  const isRegister = mode === 'register';
  const auth = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const errors = {
    name: !/^[a-zA-Z]+[ ]+[a-zA-Z]+$/.test(name) ? 'Enter your first and last name.' : '',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter a valid email.' : '',
    password: password.length < 6 ? 'Password must be at least 6 characters.' : '',
    confirmPassword: !confirmPassword
      ? 'Please confirm your password.'
      : confirmPassword !== password
        ? 'Passwords do not match.'
        : '',
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({ name: true, email: true, password: true, confirmPassword: true });
    setError('');
    if (errors.email || errors.password || (isRegister && (errors.name || errors.confirmPassword))) {
      return;
    }

    setBusy(true);
    try {
      if (isRegister) {
        await auth.register(name, email, password);
        setSentTo(email);
      } else {
        await auth.login(email, password);
        navigate('/dashboard', { replace: true });
      }
    } catch (requestError) {
      setError(errorMessage(
        requestError,
        isRegister ? 'Registration failed.' : 'Invalid email or password.',
      ));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      {sentTo ? (
        <section className="auth-card">
          <h2>Check your inbox</h2>
          <p>We sent a confirmation link to {sentTo}. It expires in 5 minutes.</p>
          <Link to="/login">Back to login</Link>
        </section>
      ) : (
        <form className="auth-card" onSubmit={submit} noValidate>
          <h2>{isRegister ? 'Create account' : 'Welcome back'}</h2>
          {isRegister && (
            <label>
              Name
              <input
                type="text"
                autoComplete="name"
                value={name}
                onBlur={() => setTouched((value) => ({ ...value, name: true }))}
                onChange={(event) => setName(event.target.value)}
              />
              {touched.name && errors.name && <span className="error">{errors.name}</span>}
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onBlur={() => setTouched((value) => ({ ...value, email: true }))}
              onChange={(event) => setEmail(event.target.value)}
            />
            {touched.email && errors.email && <span className="error">{errors.email}</span>}
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={password}
              onBlur={() => setTouched((value) => ({ ...value, password: true }))}
              onChange={(event) => setPassword(event.target.value)}
            />
            {touched.password && errors.password && <span className="error">{errors.password}</span>}
          </label>
          {isRegister && (
            <label>
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onBlur={() => setTouched((value) => ({ ...value, confirmPassword: true }))}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
              {touched.confirmPassword && errors.confirmPassword && (
                <span className="error">{errors.confirmPassword}</span>
              )}
            </label>
          )}
          {error && <span className="error form-error" role="alert">{error}</span>}
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Please wait...' : isRegister ? 'Register' : 'Log in'}
          </button>
          {isRegister
            ? <p>Already have an account? <Link to="/login">Log in</Link></p>
            : <p>No account? <Link to="/register">Register</Link></p>}
        </form>
      )}
    </main>
  );
}

type ConnectionState = 'loading' | 'connected' | 'disconnected' | 'error';

function ProfilePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [connectionStates, setConnectionStates] = useState<Record<string, ConnectionState>>({});
  const [serviceErrors, setServiceErrors] = useState<Record<string, string>>({});
  const [serviceActions, setServiceActions] = useState<Record<string, boolean>>({});
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState('');
  const services = [...new Set(ALL_WIDGETS.filter(({ service }) => service === 'soundcloud').map(({ service }) => service))];

  const checkService = useCallback(async (service: string) => {
    setConnectionStates((states) => ({ ...states, [service]: 'loading' }));
    setServiceErrors((errors) => {
      const next = { ...errors };
      delete next[service];
      return next;
    });
    try {
      const result = await apiRequest<{ connected: boolean }>(
        `/api/widgets/connected/${encodeURIComponent(service)}`,
        {},
        auth.token,
      );
      setConnectionStates((states) => ({
        ...states,
        [service]: result.connected ? 'connected' : 'disconnected',
      }));
    } catch (requestError) {
      setConnectionStates((states) => ({ ...states, [service]: 'error' }));
      setServiceErrors((errors) => ({
        ...errors,
        [service]: errorMessage(requestError, `Failed to check ${service} connection.`),
      }));
    }
  }, [auth.token]);

  useEffect(() => {
    for (const service of services) void checkService(service);
    // The catalog of services is fixed by the widget registry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkService]);

  async function connectService(service: string) {
    setServiceActions((actions) => ({ ...actions, [service]: true }));
    setServiceErrors((errors) => ({ ...errors, [service]: '' }));
    try {
      const response = await apiRequest<{ url: string }>(
        `/api/widgets/connect/${encodeURIComponent(service)}`,
        { method: 'POST', body: JSON.stringify({}) },
        auth.token,
      );
      window.location.assign(response.url);
    } catch (requestError) {
      setServiceErrors((errors) => ({
        ...errors,
        [service]: errorMessage(requestError, `Failed to connect ${service}.`),
      }));
    } finally {
      setServiceActions((actions) => ({ ...actions, [service]: false }));
    }
  }

  async function disconnectService(service: string) {
    setServiceActions((actions) => ({ ...actions, [service]: true }));
    setServiceErrors((errors) => ({ ...errors, [service]: '' }));
    try {
      await apiRequest(
        `/api/widgets/connect/${encodeURIComponent(service)}`,
        { method: 'DELETE' },
        auth.token,
      );
      setConnectionStates((states) => ({ ...states, [service]: 'disconnected' }));
    } catch (requestError) {
      setServiceErrors((errors) => ({
        ...errors,
        [service]: errorMessage(requestError, `Failed to disconnect ${service}.`),
      }));
    } finally {
      setServiceActions((actions) => ({ ...actions, [service]: false }));
    }
  }

  async function disconnectAccount() {
    setAccountBusy(true);
    setAccountError('');
    try {
      await auth.disconnect();
      navigate('/', { replace: true });
    } catch (requestError) {
      setAccountError(errorMessage(requestError, 'Failed to disconnect.'));
    } finally {
      setAccountBusy(false);
    }
  }

  async function deleteAccount() {
    if (!window.confirm('Are you sure you want to delete your account? This action cannot be undone.')) {
      return;
    }
    setAccountBusy(true);
    setAccountError('');
    try {
      await auth.deleteAccount();
      navigate('/', { replace: true });
    } catch (requestError) {
      setAccountError(errorMessage(requestError, 'Failed to delete account.'));
    } finally {
      setAccountBusy(false);
    }
  }

  return (
    <main className="profile-page">
      <div className="profile-header">
        <h1>Profile</h1>
        <p>Manage your account and connected services.</p>
      </div>
      {accountError && <p className="error" role="alert">{accountError}</p>}
      <div className="profile-grid">
        <section className="profile-section account-section">
          <h2>Account</h2>
          <div className="field">
            <span className="field-label">Name</span>
            <span className="field-value">{auth.user?.name}</span>
          </div>
          <div className="field">
            <span className="field-label">Email</span>
            <span className="field-value">{auth.user?.mail}</span>
          </div>
          <div className="account-actions">
            <button type="button" className="btn disconnect-btn" onClick={disconnectAccount} disabled={accountBusy}>
              {accountBusy ? 'Disconnecting...' : 'Disconnect'}
            </button>
          </div>
        </section>
        <section className="profile-section services-section">
          <h2>Connected services</h2>
          <p className="section-description">
            Connect your accounts to use their services in your dashboard.
          </p>
          <div className="services-list">
            {services.map((service) => {
              const status = connectionStates[service] ?? 'loading';
              const busy = Boolean(serviceActions[service]);
              return (
                <div className="service" key={service}>
                  <div>
                    <strong>{service}</strong>
                    <span>
                      {status === 'loading' && 'Checking connection...'}
                      {status === 'connected' && 'Connected'}
                      {status === 'disconnected' && 'Not connected'}
                      {status === 'error' && 'Unable to check connection'}
                    </span>
                    {serviceErrors[service] && (
                      <span className="service-error">{serviceErrors[service]}</span>
                    )}
                  </div>
                  <div className="service-actions">
                    {status === 'error' ? (
                      <button type="button" className="btn" disabled={busy} onClick={() => void checkService(service)}>
                        Retry
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn"
                        disabled={status === 'loading' || busy}
                        onClick={() => void (status === 'connected'
                          ? disconnectService(service)
                          : connectService(service))}
                      >
                        {busy ? 'Working...' : status === 'connected' ? 'Disconnect' : 'Connect'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {services.length === 0 && <p>No services are available yet.</p>}
          </div>
        </section>
      </div>
      <section className="danger-zone">
        <div className="danger-content">
          <h2>Delete account</h2>
          <p>Permanently delete your account and all associated data.</p>
        </div>
        <button type="button" className="btn delete-btn" onClick={() => void deleteAccount()} disabled={accountBusy}>
          {accountBusy ? 'Deleting...' : 'Delete account'}
        </button>
      </section>
    </main>
  );
}

function DashboardPage({ freeMode = false }: { freeMode?: boolean }) {
  return (
    <>
      {freeMode && (
        <main className="demo-page">
          <header className="demo-heading">
            <div>
              <p className="eyebrow">INTERACTIVE DEMO</p>
              <h1>Your dashboard, your way.</h1>
              <p className="description">
                Explore the dashboard by adding widgets from available services.
                No account needed.
              </p>
            </div>
          </header>
        </main>
      )}
      <DashboardCanvas freeMode={freeMode} />
    </>
  );
}

function DashboardCanvas({ freeMode }: { freeMode: boolean }) {
  const auth = useAuth();
  const ui = useDashboardUi();
  const gridElement = useRef<HTMLDivElement | null>(null);
  const grid = useRef<GridStack | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ready = useRef(freeMode);
  const [widgets, setWidgets] = useState<WidgetInstance[]>([]);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [editing, setEditing] = useState<WidgetInstance | null>(null);

  useEffect(() => {
    if (freeMode) {
      ready.current = true;
      return;
    }
    let active = true;
    apiRequest<{ widgets?: WidgetInstance[] }>('/api/user/get-map', {}, auth.token)
      .then((map) => {
        if (active) setWidgets(Array.isArray(map?.widgets) ? map.widgets : []);
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (!(requestError instanceof ApiError && requestError.status === 404)) {
          setLoadError(errorMessage(requestError, 'Failed to load dashboard.'));
        }
      })
      .finally(() => {
        if (active) ready.current = true;
      });
    return () => {
      active = false;
    };
  }, [auth.token, freeMode]);

  useEffect(() => {
    if (!gridElement.current) return;
    const instance = GridStack.init({
      column: 12,
      cellHeight: 100,
      margin: 8,
      mode: 'float',
      draggable: { handle: '.widget-drag-handle' },
    }, gridElement.current);
    if (!instance) return;
    grid.current = instance;
    instance.on('change', (_event, nodes) => {
      if (!nodes) return;
      setWidgets((current) => current.map((widget) => {
        const node = nodes.find((changed) => String(changed.id ?? changed.el?.getAttribute('gs-id') ?? '') === widget.uid);
        return node
          ? {
            ...widget,
            x: node.x,
            y: node.y,
            w: node.w ?? widget.w,
            h: node.h ?? widget.h,
          }
          : widget;
      }));
    });
    return () => {
      instance.destroy(false);
      grid.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = grid.current;
    if (!instance) return;
    for (const widget of widgets) {
      const element = gridElement.current?.querySelector<GridItemHTMLElement>(
        `[gs-id="${CSS.escape(widget.uid)}"]`,
      );
      if (!element) continue;
      if (!element.gridstackNode) {
        instance.makeWidget(element, {
          id: widget.uid,
          x: widget.x,
          y: widget.y,
          w: widget.w,
          h: widget.h,
          minW: widget.minW,
          minH: widget.minH,
        });
      }
      instance.update(element, {
        locked: widget.locked,
        noMove: widget.locked,
        noResize: widget.locked,
      });
    }
  }, [widgets]);

  useEffect(() => {
    if (freeMode || !ready.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      apiRequest('/api/user/update-map', {
        method: 'PUT',
        body: JSON.stringify({ map: { widgets } }),
      }, auth.token)
        .then(() => setSaveError(''))
        .catch((requestError: unknown) => {
          setSaveError(errorMessage(requestError, 'Failed to save dashboard.'));
        });
    }, 750);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [auth.token, freeMode, widgets]);

  function addWidget(widget: WidgetInstance) {
    setWidgets((current) => [...current, widget]);
    ui.setAddOpen(false);
  }

  function removeWidget(uid: string) {
    const element = gridElement.current?.querySelector<GridItemHTMLElement>(
      `[gs-id="${CSS.escape(uid)}"]`,
    );
    if (element && grid.current) grid.current.removeWidget(element, false);
    setWidgets((current) => current.filter((widget) => widget.uid !== uid));
    setEditing(null);
  }

  function saveWidget(updated: WidgetInstance) {
    setWidgets((current) => current.map((widget) => (
      widget.uid === updated.uid ? updated : widget
    )));
    setEditing(null);
  }

  return (
    <>
      {loadError && <p className="page-error" role="alert">{loadError}</p>}
      {saveError && <p className="page-error save-error" role="alert">{saveError}</p>}
      <div className="grid-stack dashboard" ref={gridElement}>
        {widgets.map((widget) => (
          <div
            className="grid-stack-item"
            key={widget.uid}
            gs-id={widget.uid}
            gs-x={widget.x}
            gs-y={widget.y}
            gs-w={widget.w}
            gs-h={widget.h}
          >
            <div className="grid-stack-item-content">
              <WidgetPanel
                widget={widget}
                freeMode={freeMode}
                token={auth.token}
                onModify={() => setEditing({ ...widget, params: { ...widget.params } })}
              />
            </div>
          </div>
        ))}
      </div>
      {freeMode && widgets.length === 0 && (
        <section className="empty-state demo-empty-state">
          <h2>Add your first widget</h2>
          <p>
            Your dashboard is empty for now. Choose a service and add a widget
            to bring it to life.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => ui.setAddOpen(true)}>
            + Add your first widget
          </button>
        </section>
      )}
      {ui.addOpen && (
        <AddWidgetDialog
          freeMode={freeMode}
          token={auth.token}
          onAdd={addWidget}
          onClose={() => ui.setAddOpen(false)}
        />
      )}
      {editing && (
        <ModifyWidgetDialog
          widget={editing}
          freeMode={freeMode}
          token={auth.token}
          onSave={saveWidget}
          onDelete={removeWidget}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function WidgetPanel({
  widget,
  freeMode,
  token,
  onModify,
}: {
  widget: WidgetInstance;
  freeMode: boolean;
  token: string | null;
  onModify: () => void;
}) {
  const [data, setData] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const paramsKey = JSON.stringify(widget.params);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;
    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      setLoading(true);
      try {
        const prefix = freeMode ? '/api/widgets/free' : '/api/widgets';
        const result = await apiRequest<unknown>(
          `${prefix}/${encodeURIComponent(widget.service)}/${encodeURIComponent(widget.widgetId)}`,
          {
            method: 'POST',
            body: JSON.stringify(widget.params),
            signal: controller.signal,
          },
          token,
        );
        if (active) {
          setData(result);
          setError('');
        }
      } catch (requestError) {
        if (active && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setError(errorMessage(requestError, 'Unable to load widget.'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(load, Math.max(widget.refreshSecs, 5) * 1000);
    return () => {
      active = false;
      window.clearInterval(interval);
      controller?.abort();
    };
  }, [freeMode, paramsKey, token, widget.refreshSecs, widget.service, widget.widgetId]);

  const handle = (title: ReactNode) => (
    <div className="widget-title widget-drag-handle">
      <h2>{title}</h2>
      <button
        type="button"
        className="settings-button"
        aria-label="Modify widget"
        title="Modify widget"
        onClick={onModify}
      >
        ⚙
      </button>
    </div>
  );

  if (widget.service === 'open_meteo' && widget.widgetId === 'current') {
    const weather = data as CurrentWeather | null;
    return (
      <section className="weather-widget">
        {handle('Current weather')}
        {loading && !weather ? (
          <div className="state">Loading weather...</div>
        ) : error && !weather ? (
          <div className="state error">{error}</div>
        ) : weather ? (
          <>
            <div className="weather-main">
              <div className="location">
                <span className="place">
                  {weather.place.name || `${weather.place.latitude}, ${weather.place.longitude}`}
                </span>
                {weather.place.country && <span className="country">{weather.place.country}</span>}
              </div>
              <div className="temperature-row">
                <span className="temperature">{weather.temperature.toFixed(1)}°</span>
                <span className="unit">{weather.units === 'celsius' ? 'C' : 'F'}</span>
              </div>
            </div>
            <div className="weather-details">
              <div className="detail">
                <span className="label">Feels like</span>
                <span className="value">{weather.feels_like.toFixed(1)}°</span>
              </div>
              <div className="detail">
                <span className="label">Wind</span>
                <span className="value">{Math.round(weather.wind_kmh)} km/h</span>
              </div>
            </div>
            {error && <div className="refresh-error">{error} Showing the last loaded data.</div>}
          </>
        ) : null}
      </section>
    );
  }

  if (widget.service === 'open_meteo' && widget.widgetId === 'forecast') {
    const forecast = data as DailyForecast | null;
    return (
      <section className="forecast-widget">
        {handle(forecast?.place.name || 'Weather forecast')}
        {loading && !forecast ? (
          <div className="state">Loading forecast...</div>
        ) : error && !forecast ? (
          <div className="state error">{error}</div>
        ) : forecast ? (
          <>
            {forecast.place.country && (
              <span className="country forecast-country">{forecast.place.country}</span>
            )}
            {error && <div className="refresh-error">{error} Showing the last loaded forecast.</div>}
            <div className="forecast-grid">
              {forecast.days.map((day) => (
                <div className="forecast-day" key={day.date}>
                  <div className="day-header">
                    <span className="weekday">{formatDate(day.date, 'weekday')}</span>
                    <span className="date">{formatDate(day.date, 'date')}</span>
                  </div>
                  <div className="weather-icon" aria-hidden="true">{weatherIcon(day.weather_code)}</div>
                  <div className="condition">{weatherLabel(day.weather_code)}</div>
                  <div className="temperatures">
                    <span className="temp-max">{day.temp_max.toFixed(1)}°</span>
                    <span className="temp-min">{day.temp_min.toFixed(1)}°</span>
                  </div>
                  <div className="precipitation">
                    <span className="precipitation-icon">💧</span>
                    <span>{day.precipitation_mm.toFixed(1)} mm</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </section>
    );
  }

  if (widget.service === 'soundcloud' && widget.widgetId === 'playlist') {
    const playlist = data as SoundCloudPlaylistData | null;
    const embed = playlist?.playlist.embed_url.startsWith('https://w.soundcloud.com/player/?')
      ? playlist.playlist.embed_url
      : null;
    return (
      <section className="soundcloud-widget">
        <div className="playlist-header widget-drag-handle">
          {playlist?.playlist.artwork_url
            ? <img className="playlist-artwork" src={playlist.playlist.artwork_url} alt={`${playlist.playlist.title} artwork`} />
            : <div className="playlist-artwork artwork-placeholder" aria-hidden="true">♪</div>}
          {playlist ? (
            <div className="playlist-info">
              {playlist.playlist.permalink_url
                ? <a className="playlist-title" href={playlist.playlist.permalink_url} target="_blank" rel="noopener noreferrer">{playlist.playlist.title}</a>
                : <span className="playlist-title">{playlist.playlist.title}</span>}
              <span className="track-count">{playlist.tracks.length} {playlist.tracks.length === 1 ? 'track' : 'tracks'}</span>
            </div>
          ) : <div className="playlist-info"><span className="playlist-title">SoundCloud playlist</span></div>}
          <button type="button" className="settings-button" aria-label="Modify widget" onClick={onModify}>⚙</button>
        </div>
        {loading && !playlist ? (
          <div className="state">Loading playlist...</div>
        ) : error && !playlist ? (
          <div className="state error">{error}</div>
        ) : playlist ? (
          <>
            {embed && (
              <iframe
                className="soundcloud-player"
                src={embed}
                title="SoundCloud playlist player"
                allow="autoplay"
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            )}
            {error && <div className="refresh-error">{error} Showing the last loaded playlist.</div>}
            {playlist.tracks.length === 0 ? (
              <div className="state">This playlist has no tracks.</div>
            ) : (
              <div className="track-list">
                {playlist.tracks.map((track) => (
                  <div className="track" key={track.id}>
                    {track.artwork_url
                      ? <img className="track-artwork" src={track.artwork_url} alt="" loading="lazy" />
                      : <div className="track-artwork artwork-placeholder" aria-hidden="true">♪</div>}
                    <div className="track-info">
                      {track.permalink_url
                        ? <a className="track-title" href={track.permalink_url} target="_blank" rel="noopener noreferrer" title={track.title}>{track.title}</a>
                        : <span className="track-title" title={track.title}>{track.title}</span>}
                      <span className="track-artist">{track.artist || 'Unknown artist'}</span>
                    </div>
                    <span className="track-duration">{formatDuration(track.duration_ms)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : null}
      </section>
    );
  }

  return <section className="widget-fallback">This widget is not available in this version.</section>;
}

interface WidgetConfig {
  params: Record<string, string | number>;
  refreshSecs: number;
}

function AddWidgetDialog({
  freeMode,
  token,
  onAdd,
  onClose,
}: {
  freeMode: boolean;
  token: string | null;
  onAdd: (widget: WidgetInstance) => void;
  onClose: () => void;
}) {
  const services = freeMode ? FREE_SERVICES : ALL_SERVICES;
  const registry = freeMode ? FREE_WIDGETS : ALL_WIDGETS;
  const [catalog, setCatalog] = useState<ServiceDefinition[] | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [serviceName, setServiceName] = useState('');
  const [widgetId, setWidgetId] = useState('');
  const [config, setConfig] = useState<WidgetConfig | null>(null);

  useEffect(() => {
    let active = true;
    const endpoint = freeMode ? 'catalog-free' : 'catalog';
    Promise.allSettled(services.map((service) => apiRequest<ServiceDefinition>(
      `/api/widgets/${endpoint}/${encodeURIComponent(service)}`,
      {},
      token,
    )))
      .then((results) => {
        if (!active) return;
        const successful = results.flatMap((result) => (
          result.status === 'fulfilled' ? [result.value] : []
        ));
        setCatalog(successful);
        const failed = results.filter((result) => result.status === 'rejected').length;
        if (successful.length === 0 && failed > 0) {
          setCatalogError('Unable to load available services. Please try again later.');
        } else if (failed > 0) {
          setCatalogError('Some services could not be loaded.');
        }
      });
    return () => {
      active = false;
    };
  }, [freeMode, token]);

  const selectedService = catalog?.find((service) => service.name === serviceName) ?? null;
  const widgets = (selectedService?.widgets ?? []).filter((widget) => (
    registry.some((entry) => entry.service === serviceName && entry.id === widget.id)
  ));
  const selectedWidget = widgets.find((widget) => widget.id === widgetId) ?? null;

  function selectWidget(id: string) {
    setWidgetId(id);
    const definition = widgets.find((widget) => widget.id === id);
    const entry = registry.find((item) => item.service === serviceName && item.id === id);
    if (!definition || !entry) {
      setConfig(null);
      return;
    }
    const params: Record<string, string | number> = {};
    for (const param of definition.params) {
      if (param.default == null) continue;
      if (param.type === 'string') params[param.name] = String(param.default);
      else if (Number.isFinite(Number(param.default))) params[param.name] = Number(param.default);
    }
    setConfig({ params, refreshSecs: entry.defaultRefreshSecs });
  }

  function add() {
    if (!selectedWidget || !config) return;
    const entry = registry.find((item) => item.service === serviceName && item.id === selectedWidget.id);
    if (!entry) return;
    onAdd({
      uid: crypto.randomUUID(),
      service: serviceName,
      widgetId: selectedWidget.id,
      params: config.params,
      refreshSecs: config.refreshSecs,
      locked: false,
      w: entry.w,
      h: entry.h,
      minW: entry.minW,
      minH: entry.minH,
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="widget-dialog" role="dialog" aria-modal="true" aria-labelledby="add-widget-title">
        <div className="dialog-body">
          <h2 className="dialog-title" id="add-widget-title">Add widget</h2>
          {catalogError && <p className="error" role="alert">{catalogError}</p>}
          {!catalog ? <p className="hint">Loading services...</p> : (
            <>
              <label className="field">
                <span className="field-label">Service</span>
                <select
                  value={serviceName}
                  disabled={catalog.length === 0}
                  onChange={(event) => {
                    setServiceName(event.target.value);
                    setWidgetId('');
                    setConfig(null);
                  }}
                >
                  <option value="">Choose a service</option>
                  {catalog.map((service) => <option value={service.name} key={service.name}>{service.label}</option>)}
                </select>
                {catalog.length === 0 && <small className="error">No service available.</small>}
              </label>
              <label className="field">
                <span className="field-label">Widget</span>
                <select value={widgetId} disabled={!selectedService} onChange={(event) => selectWidget(event.target.value)}>
                  <option value="">Choose a widget</option>
                  {widgets.map((widget) => <option value={widget.id} key={widget.id}>{widget.name}</option>)}
                </select>
                {selectedWidget && <small>{selectedWidget.description}</small>}
              </label>
              {selectedWidget && config && (
                <WidgetConfigForm
                  widget={selectedWidget}
                  initialConfig={config}
                  onChange={setConfig}
                />
              )}
            </>
          )}
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={!selectedWidget || !config} onClick={add}>Add</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function ModifyWidgetDialog({
  widget,
  freeMode,
  token,
  onSave,
  onDelete,
  onClose,
}: {
  widget: WidgetInstance;
  freeMode: boolean;
  token: string | null;
  onSave: (widget: WidgetInstance) => void;
  onDelete: (uid: string) => void;
  onClose: () => void;
}) {
  const [catalog, setCatalog] = useState<ServiceDefinition[] | null>(null);
  const [config, setConfig] = useState<WidgetConfig>({
    params: { ...widget.params },
    refreshSecs: widget.refreshSecs,
  });
  const [locked, setLocked] = useState(widget.locked);
  const services = freeMode ? FREE_SERVICES : ALL_SERVICES;

  useEffect(() => {
    let active = true;
    const endpoint = freeMode ? 'catalog-free' : 'catalog';
    Promise.allSettled(services.map((service) => apiRequest<ServiceDefinition>(
      `/api/widgets/${endpoint}/${encodeURIComponent(service)}`,
      {},
      token,
    )))
      .then((results) => {
        if (active) {
          setCatalog(results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []));
        }
      });
    return () => {
      active = false;
    };
  }, [freeMode, token]);

  const registry = freeMode ? FREE_WIDGETS : ALL_WIDGETS;
  const isRegistered = registry.some((entry) => entry.service === widget.service && entry.id === widget.widgetId);
  const definition = isRegistered
    ? catalog?.find((service) => service.name === widget.service)?.widgets.find((item) => item.id === widget.widgetId)
    : null;

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="widget-dialog" role="dialog" aria-modal="true" aria-labelledby="modify-widget-title">
        <div className="dialog-body">
          <div className="dialog-header">
            <button type="button" className="btn btn-secondary dialog-icon-btn" onClick={() => setLocked((value) => !value)}>
              {locked ? 'Unlock' : 'Lock'}
            </button>
            <h2 className="dialog-title" id="modify-widget-title">Modify widget</h2>
            <button type="button" className="btn btn-danger dialog-icon-btn" aria-label="Delete widget" onClick={() => onDelete(widget.uid)}>×</button>
          </div>
          {!catalog ? <p className="hint">Loading widget settings...</p> : definition ? (
            <WidgetConfigForm widget={definition} initialConfig={config} onChange={setConfig} />
          ) : (
            <p className="error">This widget configuration is no longer available.</p>
          )}
          <div className="actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!config || !definition}
              onClick={() => onSave({ ...widget, params: { ...config.params }, refreshSecs: config.refreshSecs, locked })}
            >
              Save
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function WidgetConfigForm({
  widget,
  initialConfig,
  onChange,
}: {
  widget: WidgetDefinition;
  initialConfig: WidgetConfig;
  onChange: (config: WidgetConfig) => void;
}) {
  const [values, setValues] = useState<Record<string, string | number>>(initialConfig.params);
  const initialUnit = initialConfig.refreshSecs % 86400 === 0
    ? 'days'
    : initialConfig.refreshSecs % 3600 === 0
      ? 'hours'
      : initialConfig.refreshSecs % 60 === 0
        ? 'minutes'
        : 'seconds';
  const [unit, setUnit] = useState(initialUnit);
  const multiplier = unit === 'days' ? 86400 : unit === 'hours' ? 3600 : unit === 'minutes' ? 60 : 1;
  const [refreshValue, setRefreshValue] = useState(initialConfig.refreshSecs / multiplier);

  useEffect(() => {
    setValues(initialConfig.params);
  }, [initialConfig.params]);

  function updateParam(param: ParamDefinition, raw: string) {
    const next = { ...values };
    if (raw === '') {
      delete next[param.name];
    } else if (param.type === 'string') {
      next[param.name] = raw;
    } else {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) next[param.name] = parsed;
      else delete next[param.name];
    }
    setValues(next);
    onChange({ params: next, refreshSecs: Math.max(5, refreshValue * multiplier) });
  }

  function updateRefresh(raw: string, nextUnit = unit) {
    const value = Number(raw);
    const safeValue = Number.isFinite(value) && value > 0 ? value : 1;
    setRefreshValue(safeValue);
    const nextMultiplier = nextUnit === 'days' ? 86400 : nextUnit === 'hours' ? 3600 : nextUnit === 'minutes' ? 60 : 1;
    onChange({ params: values, refreshSecs: Math.max(5, safeValue * nextMultiplier) });
  }

  function changeUnit(nextUnit: string) {
    if (!['seconds', 'minutes', 'hours', 'days'].includes(nextUnit)) return;
    const seconds = refreshValue * multiplier;
    setUnit(nextUnit);
    const nextMultiplier = nextUnit === 'days' ? 86400 : nextUnit === 'hours' ? 3600 : nextUnit === 'minutes' ? 60 : 1;
    const converted = seconds / nextMultiplier;
    setRefreshValue(Number.isInteger(converted) ? converted : Number(converted.toFixed(2)));
    onChange({ params: values, refreshSecs: Math.max(5, seconds) });
  }

  return (
    <div className="params-grid">
      {widget.params.map((param) => (
        <label className="field" key={param.name}>
          <span className="field-label">
            {param.name}
            {param.optional && <span className="optional">(optional)</span>}
          </span>
          {param.enum?.length ? (
            <select
              required={!param.optional}
              value={values[param.name] ?? ''}
              onChange={(event) => updateParam(param, event.target.value)}
            >
              {param.optional && <option value="">(default)</option>}
              {param.enum.map((option) => (
                <option key={`${option.value}`} value={option.value}>{option.label}</option>
              ))}
            </select>
          ) : (
            <input
              type={param.type === 'string' ? 'text' : 'number'}
              required={!param.optional}
              min={param.type !== 'string' ? param.minimum : undefined}
              max={param.type !== 'string' ? param.maximum : undefined}
              step={param.type === 'integer' ? 1 : param.type === 'string' ? undefined : 'any'}
              placeholder={param.default == null ? '' : String(param.default)}
              value={values[param.name] ?? ''}
              onChange={(event) => updateParam(param, event.target.value)}
            />
          )}
        </label>
      ))}
      <div className="field refresh">
        <span className="field-label">Refresh every</span>
        <div className="refresh-input">
          <input
            type="number"
            min="1"
            value={refreshValue}
            onChange={(event) => updateRefresh(event.target.value)}
          />
          <select value={unit} onChange={(event) => changeUnit(event.target.value)}>
            <option value="seconds">Seconds</option>
            <option value="minutes">Minutes</option>
            <option value="hours">Hours</option>
            <option value="days">Days</option>
          </select>
        </div>
      </div>
    </div>
  );
}

function formatDate(date: string, part: 'weekday' | 'date'): string {
  const parsed = new Date(`${date}T12:00:00`);
  return part === 'weekday'
    ? new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(parsed)
    : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(parsed);
}

function weatherLabel(code: number): string {
  if (code === 0) return 'Clear';
  if ([1, 2, 3].includes(code)) return 'Cloudy';
  if ([45, 48].includes(code)) return 'Fog';
  if ([51, 53, 55, 56, 57].includes(code)) return 'Drizzle';
  if ([61, 63, 65, 66, 67].includes(code)) return 'Rain';
  if ([71, 73, 75, 77].includes(code)) return 'Snow';
  if ([80, 81, 82].includes(code)) return 'Showers';
  if ([85, 86].includes(code)) return 'Snow showers';
  if ([95, 96, 99].includes(code)) return 'Thunderstorm';
  return 'Unknown';
}

function weatherIcon(code: number): string {
  if (code === 0) return '☀️';
  if ([1, 2].includes(code)) return '🌤️';
  if (code === 3) return '☁️';
  if ([45, 48].includes(code)) return '🌫️';
  if ([51, 53, 55, 56, 57].includes(code)) return '🌦️';
  if ([61, 63, 65, 66, 67].includes(code)) return '🌧️';
  if ([71, 73, 75, 77].includes(code)) return '❄️';
  if ([80, 81, 82].includes(code)) return '🌦️';
  if ([85, 86].includes(code)) return '🌨️';
  if ([95, 96, 99].includes(code)) return '⛈️';
  return '🌡️';
}

function formatDuration(durationMs: number | null): string {
  if (durationMs == null || !Number.isFinite(durationMs)) return '--:--';
  const totalSeconds = Math.floor(durationMs / 1000);
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

export default function App() {
  return (
    <AuthProvider>
      <DashboardUiProvider>
        <AppLayout />
      </DashboardUiProvider>
    </AuthProvider>
  );
}
