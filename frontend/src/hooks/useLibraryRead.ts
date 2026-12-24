import { useI18n } from '../context/I18nContext';
import { getStoredUser } from '../lib/storage';
import { useMemo } from 'react';
import { useApi } from './useApi';
import { useAuth } from '../context/AuthContext';
import { useOffline } from '../context/OfflineContext';
import { offlineLibrary } from '../lib/offlineLibrary';
import { readLibraryResource } from '../lib/libraryReader';
import type { Song, SongVersion, Setlist, SongListItem, SetlistListItem } from '../types';
import type { LibraryPage, LibraryQuery } from '../types/offline';
import { libraryQueryString } from '../lib/libraryQuery';
import { flagFailedWrite, type LibraryChange } from '../lib/offlineChanges';
import type { OfflineState } from '../types/offline';
import { ApiError } from '../lib/api';

export function useLibraryRead() {
  const { t } = useI18n();
  const call = useApi();
  const { user } = useAuth();
  const accountId = user?.id;
  const { reportSource, refresh } = useOffline();
  return useMemo(() => {
    /** This account's downloaded copy; refused when another account is signed in on this device. */
    async function deviceCopy<T>(cached: (account: number) => Promise<T>) {
      const signedIn = () => !!accountId && getStoredUser()?.id === accountId;
      if (!signedIn()) throw new Error(t('offline.signInRequired'));
      const result = await cached(accountId!);
      if (!signedIn()) throw new Error(t('offline.signInRequired'));
      return result;
    }
    async function read<T>(path: string, cached?: (account: number, allowStale: boolean) => Promise<T>, eviction?: LibraryChange, fresh = false) {
      let before: OfflineState | undefined;
      let stateUnavailable = false;
      const currentSession = () => getStoredUser()?.sessionId === user?.sessionId;
      const local = cached && accountId && !fresh ? () => deviceCopy(id => cached(id, false)) : undefined;
      return readLibraryResource({ online: navigator.onLine !== false && user?.sessionId !== '', local },
        async () => {
          if (eviction && accountId) {
            try { before = await offlineLibrary.state(); }
            catch { stateUnavailable = true; }
          }
          const result = await call<T>('GET', path);
          if (currentSession()) {
            if (accountId && before && (eviction?.kind === 'song' || eviction?.kind === 'setlist')) {
              try { await offlineLibrary.acknowledgeAccess(accountId, eviction, before, currentSession); }
              catch {
                if (currentSession()) { flagFailedWrite(accountId); void refresh(true); }
              }
            }
            if (currentSession()) reportSource(false);
          }
          return result;
        },
        cached ? async () => {
          const result = await deviceCopy(id => cached(id, true));
          reportSource(true);
          return result;
        } : undefined,
        async () => {
          if (!accountId || !eviction || !currentSession()) return;
          if (!stateUnavailable) {
            if (!before?.revision || before.accountId !== accountId) return;
            try {
              if (await offlineLibrary.change(accountId, eviction, before)) void refresh();
              return;
            } catch { /* Bypass an unverified download until a full refresh succeeds. */ }
          }
          if (currentSession()) {
            flagFailedWrite(accountId);
            void refresh(true);
          }
        });
    }
    const getSetlist = (id: number, publicOnly: boolean, fresh: boolean) => publicOnly
      ? read<Setlist>(`/api/setlists/public/${id}`, undefined, { kind: 'setlist', id, remove: true, publicDenied: true })
      : read<Setlist>(`/api/setlists/${id}`, account => offlineLibrary.getSetlist(account, id), { kind: 'setlist', id, remove: true }, fresh);
    /** The viewer's own copy when signed in, else (or when it is not theirs) the public one. `fresh` skips the download (editors). */
    const getSetlistForViewer = async (id: number, { fresh = false } = {}) => {
      if (!accountId) return getSetlist(id, true, fresh);
      try {
        return await getSetlist(id, false, fresh);
      } catch (error) {
        if (getStoredUser()?.sessionId === user?.sessionId && error instanceof ApiError && error.code !== 'ACCOUNT_DISABLED' &&
            (error.status === 403 || error.status === 404)) return getSetlist(id, true, fresh);
        throw error;
      }
    };
    return {
      getSong: (id: number) => read<Song>(`/api/songs/${id}`, account => offlineLibrary.getSong(account, id), { kind: 'song', id, remove: true }),
      getVersions: (id: number) => read<SongVersion[]>(`/api/songs/${id}/versions`, account => offlineLibrary.getVersions(account, id)),
      getSetlistForViewer,
      querySongs: (query: LibraryQuery) => read<LibraryPage<SongListItem, 'songs'>>(`/api/songs${query.own ? '' : '/public'}${libraryQueryString(query)}`, (account, allowStale) => offlineLibrary.querySongs(account, query, allowStale)),
      querySetlists: (query: LibraryQuery) => read<LibraryPage<SetlistListItem, 'setlists'>>(`/api/setlists${libraryQueryString(query)}`, (account, allowStale) => offlineLibrary.querySetlists(account, query, allowStale)),
    };
  }, [call, accountId, user?.sessionId, reportSource, refresh, t]);
}
