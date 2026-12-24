import { useI18n } from './I18nContext';
import { liveQuery } from 'dexie';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useCallbackRef, useDocumentVisibility, useNetwork, useWindowEvent } from '@mantine/hooks';
import { useActiveRef } from '../hooks/useActiveRef';
import { useAuth } from './AuthContext';
import { offlineLibrary } from '../lib/offlineLibrary';
import { flagFailedWrite, type LibraryChange } from '../lib/offlineChanges';
import { downloadOfflineLibrary } from '../lib/offlineDownload';
import { usePersistentStorage } from '../hooks/usePersistentStorage';
import { getStoredUser, USER_STORAGE_KEY } from '../lib/storage';
import { errorMessage } from '../lib/errors';
import { ApiError, isServerUnreachable } from '../lib/api';
import { anySignal, timeoutSignal } from '../lib/util';
import type { OfflineState } from '../types/offline';

const noop = () => {};
const OfflineContext = createContext({
  state: undefined as OfflineState | undefined, busy: false, error: '', shellError: '', shellReady: false,
  activity: false, enabled: false, readOnly: false, usingDownload: false, online: true,
  persisted: null as boolean | null, requestPersistence: async () => null as boolean | null,
  refresh: async (_force = false) => {}, enable: async () => {}, disable: async () => {},
  reportSource: (_downloaded: boolean) => {}, setShellReady: (_ready: boolean) => {},
  setShellError: (_message: string) => {}, holdRefresh: (_hold: boolean) => noop,
  markLibraryChanged: async (_change: LibraryChange) => {},
});

export function OfflineProvider({ children }: { children: ReactNode }) {
  const { t, tReplace } = useI18n();
  const { user, logout } = useAuth();
  const network = useNetwork();
  const visibility = useDocumentVisibility();
  const [activity, setActivity] = useState(false);
  const [state, setState] = useState<OfflineState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shellError, setShellError] = useState('');
  const [shellReady, setShellReady] = useState(false);
  const [usingDownload, setUsingDownload] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const holds = useRef(0);
  // Stale: the next sync skips the 5-minute check (true at start, after a save, after a failed sync).
  const stale = useRef(true);
  // A concurrent local save schedules another refresh after this one.
  const writeSerial = useRef(0);
  const account = useRef<number | undefined>(undefined);
  const mountedRef = useActiveRef();
  const readState = useCallback(async () => {
    const next = await offlineLibrary.status();
    if (mountedRef.current) setState(next);
    return next;
  }, [mountedRef]);
  const reportSource = useCallback((downloaded: boolean) => setUsingDownload(downloaded), []);
  const enabled = !!user && state?.accountId === user.id && state.enabled;
  const { persisted, request: requestPersistence } = usePersistentStorage(enabled);
  // Automatic retries may outlive the session that started the download.
  const refreshLatest = useCallbackRef(refreshCurrentSession);
  const refresh = useCallback(async (force = false): Promise<void> => {
    if (!mountedRef.current || !user?.sessionId || navigator.onLine === false || controller.current || (!force && holds.current)) return;
    const currentSession = () => {
      const stored = getStoredUser();
      return stored?.id === user.id && stored.sessionId === user.sessionId;
    };
    if (!currentSession()) return;
    const abort = new AbortController();
    controller.current = abort;
    const serial = writeSerial.current;
    let initialRevision: number | undefined;
    let ran = false;
    let hasDownload = false;
    try {
      const current = await offlineLibrary.state();
      if (abort.signal.aborted || !mountedRef.current || !currentSession() ||
          !current?.enabled || current.accountId !== user.id || (!force && holds.current)) return;
      if (!force && !stale.current && !current.fullRefresh && !current.pending?.length && current.checkedAt && Date.now() - current.checkedAt < 300_000) return;
      ran = true;
      initialRevision = current.localRevision;
      // status() drops the revision when rows are missing, so only a usable download locks editing.
      hasDownload = !!(await offlineLibrary.status())?.revision;
      if (abort.signal.aborted || !currentSession()) return;
      setBusy(true);
      setError('');
      const updated = await downloadOfflineLibrary(user, offlineLibrary, anySignal([abort.signal, timeoutSignal(60_000)]),
        currentSession);
      if (updated && !abort.signal.aborted && currentSession()) {
        setUsingDownload(false);
        if (serial === writeSerial.current) stale.current = false;
      }
    } catch (err) {
      if (!abort.signal.aborted && mountedRef.current && currentSession()) {
        setError(errorMessage(err, t('offline.downloadFailed')));
        stale.current = true;
        if (hasDownload && isServerUnreachable(err)) setUsingDownload(true);
        if (err instanceof ApiError && (err.status === 401 || err.code === 'ACCOUNT_DISABLED')) logout();
      }
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        if (mountedRef.current) setBusy(false);
        const latest = mountedRef.current ? await readState().catch(() => undefined) : undefined;
        // A save landed while this sync ran: its snapshot predates the save.
        if (ran && !abort.signal.aborted && (writeSerial.current !== serial ||
            (latest?.pending?.length && latest.localRevision !== initialRevision))) void refreshLatest();
      }
    }
  }, [user, logout, readState, mountedRef, refreshLatest, t]);
  function refreshCurrentSession(): Promise<void> { return refresh(); }

  const holdRefresh = useCallback((hold: boolean) => {
    if (!hold) return noop;
    holds.current++;
    setActivity(true);
    return () => { holds.current--; setActivity(holds.current > 0); if (!holds.current) void refreshLatest(); };
  }, [refreshLatest]);
  const markLibraryChanged = useCallback(async (change: LibraryChange) => {
    if (!user || getStoredUser()?.sessionId !== user.sessionId) return;
    writeSerial.current++;
    stale.current = true;
    try {
      await offlineLibrary.change(user.id, change);
    } catch {
      flagFailedWrite(user.id);
      setError(t('offline.savedRefresh'));
    }
    void refreshLatest();
  }, [user, refreshLatest, t]);
  const enable = useCallback(async () => {
    if (!user || getStoredUser()?.id !== user.id) return;
    setError('');
    try {
      if (!('serviceWorker' in navigator) || !window.isSecureContext || !import.meta.env.PROD) {
        throw new Error(t('offline.requiresHttps'));
      }
      await offlineLibrary.enable(user.id);
      await readState();
      void requestPersistence();
      await refresh(true);
    } catch (err) { setError(errorMessage(err)); }
  }, [user, readState, refresh, requestPersistence, t]);
  const disable = useCallback(async () => {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    try {
      if (user) await offlineLibrary.disable(user.id);
      setError('');
      setUsingDownload(false);
      await readState();
    } catch (err) { setError(errorMessage(err)); }
  }, [user, readState]);
  useEffect(() => {
    const subscription = liveQuery(() => offlineLibrary.status()).subscribe({ next: setState, error: err => { setState(undefined); setError(tReplace('offline.storageUnavailable', { message: errorMessage(err) })); } });
    return () => subscription.unsubscribe();
  }, [tReplace]);
  useEffect(() => { if (visibility === 'visible') void refreshLatest(); }, [visibility, refreshLatest]);
  useEffect(() => {
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    let active = true;
    controller.current?.abort();
    controller.current = null;
    stale.current = true;
    setBusy(false);
    // A new session for the same account keeps a waiting save and viewing-only mode.
    if (account.current !== user?.id) {
      account.current = user?.id;
      setUsingDownload(false);
    }
    void readState().then(async current => {
      if (!active || getStoredUser()?.id !== user?.id) return;
      if (current && current.accountId !== user?.id) {
        await offlineLibrary.disable(current.accountId);
        await readState();
      } else if (user) void refreshLatest();
    }).catch(err => { if (active) setError(tReplace('offline.storageUnavailable', { message: errorMessage(err) })); });
    return () => { active = false; controller.current?.abort(); };
  }, [user, readState, refreshLatest, tReplace]);
  useWindowEvent('online', () => { void refreshLatest(); });
  useWindowEvent('focus', () => { void readState().then(() => refreshLatest()).catch(() => {}); });
  useWindowEvent('storage', (event) => {
    if (event.key === USER_STORAGE_KEY) { controller.current?.abort(); void readState().catch(() => {}); }
  });
  const value = useMemo(() => ({ state: state?.accountId === user?.id ? state : undefined,
    activity, busy, error, shellError, shellReady, enabled, persisted, requestPersistence, usingDownload, online: network.online,
    readOnly: !network.online || usingDownload, refresh, enable, disable, reportSource,
    setShellReady, setShellError, holdRefresh, markLibraryChanged,
  }), [activity, state, user?.id, busy, error, shellError, shellReady, enabled, persisted, requestPersistence, usingDownload, network.online, refresh, enable, disable, reportSource, holdRefresh, markLibraryChanged]);
  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}

export function useOffline() { return useContext(OfflineContext); }

export function useOfflineActivity(active: boolean) {
  const { holdRefresh } = useOffline();
  useEffect(() => holdRefresh(active), [active, holdRefresh]);
}
