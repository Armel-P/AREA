import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiRequest, errorMessage } from '../api';
import { useAuth } from '../auth/AuthContext';
import { ALL_WIDGETS } from '../widgetRegistry';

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
                    <span role="status">
                      {status === 'loading' && 'Checking connection...'}
                      {status === 'connected' && 'Connected'}
                      {status === 'disconnected' && 'Not connected'}
                      {status === 'error' && 'Unable to check connection'}
                    </span>
                    {serviceErrors[service] && (
                      <span className="service-error" role="alert">{serviceErrors[service]}</span>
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

export { ProfilePage };