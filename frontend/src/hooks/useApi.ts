import { libraryMutation } from '../lib/offlineChanges';
import { getStoredUser } from '../lib/storage';
import { useCallback } from 'react';
import { api, ApiError, type ApiCaller } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useWriteLock } from './useWriteLock';
import { useOffline } from '../context/OfflineContext';

export function useApi() {
  const { user, logout } = useAuth();
  const isWriteLocked = useWriteLock();
  const { markLibraryChanged } = useOffline();

  const call: ApiCaller = useCallback(<T = unknown>(method: string, path: string, body?: unknown): Promise<T> => {
    if (user && !user.sessionId) return Promise.reject(new Error('Sign in to finish upgrading your account.'));
    if (method !== 'GET' && isWriteLocked()) return Promise.reject(new Error('Connect to the server to make changes.'));
    return api<T>(method, path, body, user?.sessionId).then(async (result) => {
      if (getStoredUser()?.sessionId !== user?.sessionId) throw new Error('Your sign-in changed. Reload and try again.');
      const change = libraryMutation(method, path, result);
      if (change) await markLibraryChanged(change);
      return result;
    }, (err) => {
      if (user && getStoredUser()?.sessionId === user.sessionId && err instanceof ApiError && (err.status === 401 || err.code === 'ACCOUNT_DISABLED')) {
        logout();
      }
      throw err;
    });
  }, [user, logout, isWriteLocked, markLibraryChanged]);

  return call;
}
