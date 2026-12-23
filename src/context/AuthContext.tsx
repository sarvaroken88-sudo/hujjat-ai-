import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest, getAccessToken, setAccessToken } from '../lib/api';
import type { User } from '../types';

interface RegisterPayload {
  fullName: string;
  email: string;
  password: string;
  companyName?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (
    payload: RegisterPayload
  ) => Promise<{ user: User; emailVerifyPreviewToken: string | null }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  setUserDirectly: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const data = await apiRequest<{ user: User }>('/api/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (getAccessToken()) {
          const data = await apiRequest<{ user: User }>('/api/auth/me');
          if (active) setUser(data.user);
        } else {
          // Try silent cookie refresh if available
          const refreshed = await apiRequest<{ accessToken: string; user: User }>(
            '/api/auth/refresh',
            { method: 'POST', skipAuthRefresh: true }
          ).catch(() => null);
          if (refreshed?.accessToken) {
            setAccessToken(refreshed.accessToken);
            if (active) setUser(refreshed.user);
          }
        }
      } catch {
        setAccessToken(null);
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const data = await apiRequest<{ accessToken: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      skipAuthRefresh: true,
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const data = await apiRequest<{
      accessToken: string;
      user: User;
      emailVerifyPreviewToken?: string | null;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        fullName: payload.fullName.trim(),
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
        companyName: payload.companyName?.trim() || undefined,
      }),
      skipAuthRefresh: true,
    });
    // Set token and user directly so signup succeeds atomically without a fragile extra /me call.
    setAccessToken(data.accessToken);
    setUser(data.user);
    return {
      user: data.user,
      emailVerifyPreviewToken: data.emailVerifyPreviewToken ?? null,
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', skipAuthRefresh: true });
    } catch {
      // Always clear local state on logout
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        refreshUser,
        setUserDirectly: setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
