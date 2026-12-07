/** Snapshot data affected by a successful server write. */
export type LibraryChange =
  | { kind: 'songs' }
  | { kind: 'song'; id: number; parentId?: number; remove?: boolean }
  | { kind: 'setlist'; id: number; remove?: boolean; publicDenied?: boolean }
  | { kind: 'user'; id: number; username?: string };

function resultId(result: unknown, key: string) {
  const id = result && typeof result === 'object' ? (result as Record<string, unknown>)[key] : null;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function libraryMutation(method: string, path: string, result: unknown): LibraryChange | undefined {
  const [, api, area, value, action] = path.split('/');
  if (api !== 'api' || method === 'GET') return;
  const id = Number(value);
  if (area === 'songs') {
    if (action === 'correction') return;
    if (value === 'import') return resultId(result, 'imported') ? { kind: 'songs' } : undefined;
    if (method === 'POST') {
      const added = resultId(result, 'id');
      return added ? { kind: 'song', id: added, parentId: id || undefined } : undefined;
    }
    if (id) return { kind: 'song', id, remove: method === 'DELETE' };
  }
  if (area === 'setlists') {
    const setlistId = id || resultId(result, 'id');
    if (setlistId) return { kind: 'setlist', id: setlistId, remove: method === 'DELETE' && !action };
  }
  if (area === 'corrections' && action === 'approve') {
    const target = resultId(result, 'target_id');
    if (target) return { kind: 'song', id: target };
  }
  if (area === 'admin' && method === 'DELETE' && Number(action)) {
    if (value === 'users') {
      const username = result && typeof result === 'object' && 'username' in result ? result.username : undefined;
      return { kind: 'user', id: Number(action), username: typeof username === 'string' ? username : undefined };
    }
    if (value === 'songs') return { kind: 'song', id: Number(action), remove: true };
  }
}

// A failed IndexedDB write must not turn an acknowledged server save into a retry.
const failedWrites = new Map<number, string>();
const failureKey = (id: number) => `cv_offline_refresh_required_${id}`;
export function failedWrite(id: number) {
  try { return localStorage.getItem(failureKey(id)) || failedWrites.get(id); }
  catch { return failedWrites.get(id); }
}
export function flagFailedWrite(id: number) {
  const nonce = crypto.randomUUID?.() ?? String(Date.now());
  try {
    localStorage.setItem(failureKey(id), nonce);
    failedWrites.delete(id);
  } catch { failedWrites.set(id, nonce); }
}
export function clearFailedWrite(id: number, previous: string | undefined) {
  if (!previous || failedWrite(id) !== previous) return;
  failedWrites.delete(id);
  try { localStorage.removeItem(failureKey(id)); } catch { /* memory guard cleared */ }
}
