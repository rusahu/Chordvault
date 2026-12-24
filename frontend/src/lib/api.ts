import { t, tReplace } from './i18n';
import { timeoutSignal } from './util';

export class ApiError extends Error {
  status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type ApiCaller = <T = unknown>(method: string, path: string, body?: unknown) => Promise<T>;

export const authHeaders = (sessionId?: string | null): Record<string, string> =>
  sessionId ? { 'X-ChordVault-Session': sessionId } : {};

/** The server's `error` message when the body carries one, else `fallback`. */
export async function responseError(res: Response, fallback: string): Promise<ApiError> {
  try {
    const data = await res.json();
    if (data?.error) return new ApiError(data.error, res.status, data.code);
  } catch {
    /* non-JSON error body */
  }
  return new ApiError(fallback, res.status);
}

/** True when the server could not answer: no connection, a timeout, or a server error. */
export function isServerUnreachable(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError') ||
    (error instanceof ApiError && error.status >= 500);
}

export async function api<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  sessionId?: string | null,
  signal?: AbortSignal
): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: sessionId || path.startsWith('/api/auth/') ? 'same-origin' : 'omit',
    signal: signal ?? (method === 'GET' ? timeoutSignal(8000) : undefined),
    headers: { 'Content-Type': 'application/json', ...authHeaders(sessionId) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await responseError(res, tReplace('common.serverError', { status: res.status }));
  try {
    return await res.json() as T;
  } catch {
    throw new ApiError(t('common.invalidResponse'), res.status);
  }
}

export interface ImportResult {
  imported: number;
  skipped: { index: number; reason: string }[];
  errors: { index: number; error: string }[];
}

export function importSongs(songs: { content: string }[], sessionId: string): Promise<ImportResult> {
  return api<ImportResult>('POST', '/api/songs/import', { songs }, sessionId);
}

export function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const m = /filename="?([^";]+)"?/.exec(header);
  return m ? m[1] : fallback;
}

export async function exportSongsBlob(sessionId: string): Promise<{ blob: Blob; filename: string }> {
  const res = await fetch('/api/songs/export', { headers: authHeaders(sessionId) });
  if (!res.ok) throw await responseError(res, tReplace('common.exportFailed', { status: res.status }));
  const blob = await res.blob();
  const filename = filenameFromDisposition(res.headers.get('Content-Disposition'), 'chordvault-export.zip');
  return { blob, filename };
}
