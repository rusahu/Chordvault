import { t, tReplace } from './i18n';
import type { User } from '../types';
import { authHeaders, responseError } from './api';
import { clearFailedWrite, failedWrite } from './offlineChanges';
import { offlineLibrary } from './offlineLibrary';

export async function downloadOfflineLibrary(user: User, library = offlineLibrary, signal?: AbortSignal, currentSession = () => true) {
  const ticket = await library.beginRefresh(user.id);
  if (!ticket) return false;
  const current = await library.state();
  const headers = authHeaders(user.sessionId);
  const failure = failedWrite(user.id);
  if (!failure && !current?.fullRefresh && current?.revision) headers['If-None-Match'] = current.revision;
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch('/api/offline-library', { headers, signal, cache: 'no-store' });
    if (signal?.aborted) throw signal.reason;
    if (!currentSession()) return false;
    if (response.status === 304) {
      if (headers['If-None-Match'] && failure === failedWrite(user.id) && await library.markChecked(ticket, response.headers.get('etag') || '')) return true;
      delete headers['If-None-Match'];
      continue;
    }
    if (!response.ok) {
      const error = await responseError(response, tReplace('offline.downloadStatus', { status: response.status }));
      if (signal?.aborted) throw signal.reason;
      if (!currentSession()) return false;
      if (response.status === 401 || response.status === 403) {
        try {
          if (!await library.disable(user.id, ticket, currentSession)) return false;
        } catch (cause) {
          // Logout still needs the server's rejection if IndexedDB is unavailable.
          Object.assign(error, { cause });
        }
      }
      throw error;
    }
    const snapshot: unknown = await response.json();
    if (signal?.aborted) throw signal.reason;
    if (!currentSession() || failedWrite(user.id) !== failure) return false;
    const replaced = await library.replaceDownload(ticket, snapshot, response.headers.get('etag') || '');
    if (replaced) clearFailedWrite(user.id, failure);
    return replaced;
  }
  throw new Error(t('offline.verifyFailed'));
}
