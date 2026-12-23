import { createContext, useContext, useState, useCallback, useMemo, useEffect, type ReactNode } from 'react';
import type { User } from '../types';
import { getStoredUser, setStoredUser, removeStoredUser, clearSearchSession, USER_STORAGE_KEY } from '../lib/storage';
import { api, ApiError } from '../lib/api';
import { isAdminRole } from '../lib/constants';

import { useWindowEvent } from '@mantine/hooks';
import { offlineLibrary } from '../lib/offlineLibrary';

interface AuthContextValue {
  user: User | null;
  isAdmin: boolean;
  login: (user: User) => void;
  logout: () => void;
}

const pendingLogout = 'cv_pending_logout';

async function finishLogout() {
  const sessionId = localStorage.getItem(pendingLogout);
  if (!sessionId || !navigator.onLine) return;
  try {
    await api('POST', '/api/auth/logout', {}, sessionId);
  } catch (error) {
    if (!(error instanceof ApiError) || ![401, 403, 409].includes(error.status)) return;
  }
  if (localStorage.getItem(pendingLogout) === sessionId) localStorage.removeItem(pendingLogout);
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => getStoredUser());

  const login = useCallback((u: User) => {
    const previous = getStoredUser();
    if (previous && previous.id !== u.id) void offlineLibrary.disable(previous.id).catch(() => {});
    setUser(u);
    setStoredUser(u);
    clearSearchSession();
  }, []);

  const logout = useCallback(() => {
    const previous = getStoredUser();
    if (previous) void offlineLibrary.disable(previous.id).catch(() => {});
    if (previous?.sessionId) {
      localStorage.setItem(pendingLogout, previous.sessionId);
      void finishLogout();
    }
    setUser(null);
    removeStoredUser();
    clearSearchSession();
  }, []);

  const syncStoredUser = useCallback(() => {
    const next = getStoredUser();
    if (next?.displayName === user?.displayName && next?.id === user?.id && next?.sessionId === user?.sessionId
      && next?.role === user?.role && next?.username === user?.username) return;
    if (user && user.id !== next?.id) void offlineLibrary.disable(user.id).catch(() => {});
    setUser(next);
    clearSearchSession();
  }, [user]);

  useEffect(() => { void finishLogout(); }, []);
  useWindowEvent('online', () => { void finishLogout(); });
  useWindowEvent('storage', event => {
    if (event.key === USER_STORAGE_KEY || event.key === null) syncStoredUser();
  });
  useWindowEvent('focus', syncStoredUser);

  const isAdmin = useMemo(() => user ? isAdminRole(user.role) : false, [user]);

  const value = useMemo(() => ({ user, isAdmin, login, logout }), [user, isAdmin, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
