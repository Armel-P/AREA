import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest } from '../api';
import type { AuthResponse, UserInfo } from '../types';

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

export { AuthProvider, useAuth };