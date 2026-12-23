import { renderHook, act } from '@testing-library/react';
import { useApi } from '../useApi';
import { api, ApiError } from '../../lib/api';
const { offline, user, logout } = vi.hoisted(() => ({ offline: { readOnly: false, markLibraryChanged: vi.fn() }, user: { id: 1, sessionId: 'fixture' }, logout: vi.fn() }));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => offline }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user, logout }) }));
vi.mock('../../lib/api', async original => ({ ...await original<typeof import('../../lib/api')>(), api: vi.fn(async () => ({})) }));
beforeEach(() => localStorage.setItem('cv_user', JSON.stringify(user)));
afterEach(() => { offline.readOnly = false; vi.restoreAllMocks(); vi.clearAllMocks(); });
it('keeps the reader callback stable and rejects writes in downloaded mode', async () => {
  const hook = renderHook(() => useApi());
  const original = hook.result.current;
  offline.readOnly = true;
  hook.rerender();
  expect(hook.result.current).toBe(original);
  await expect(hook.result.current('PUT', '/api/songs/1', {})).rejects.toThrow('Connect');
  expect(api).not.toHaveBeenCalled();
  await act(async () => { await hook.result.current('GET', '/api/songs/1'); });
  expect(api).toHaveBeenCalledOnce();
});
it('also blocks keyboard/handler writes before the connectivity hook rerenders', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const hook = renderHook(() => useApi());
  await expect(hook.result.current('DELETE', '/api/songs/1')).rejects.toThrow('Connect');
  expect(api).not.toHaveBeenCalled();
});
it('retains the existing logout behavior for expired online credentials', async () => {
  vi.mocked(api).mockRejectedValueOnce(new ApiError('Expired', 401));
  const hook = renderHook(() => useApi());
  await expect(hook.result.current('GET', '/api/songs/1')).rejects.toThrow('Expired');
  expect(logout).toHaveBeenCalledOnce();
});
it('reports a successful save before the caller continues', async () => {
  const hook = renderHook(() => useApi());
  await hook.result.current('PUT', '/api/songs/1', {});
  expect(offline.markLibraryChanged).toHaveBeenCalledOnce();
});
it('does not report reads or failed saves', async () => {
  const hook = renderHook(() => useApi());
  await hook.result.current('GET', '/api/songs/1');
  vi.mocked(api).mockRejectedValueOnce(new ApiError('down', 500));
  await expect(hook.result.current('POST', '/api/songs', {})).rejects.toThrow('down');
  expect(offline.markLibraryChanged).not.toHaveBeenCalled();
});

it('does not mark a settings write as pending or log out a newer session on a late rejection', async () => {
  const hook = renderHook(() => useApi());
  await hook.result.current('PUT', '/api/settings/languages', {});
  expect(offline.markLibraryChanged).not.toHaveBeenCalled();
  localStorage.setItem('cv_user', JSON.stringify({ id: 2, sessionId: 'new' }));
  vi.mocked(api).mockRejectedValueOnce(new ApiError('Expired', 401));
  await expect(hook.result.current('GET', '/api/setlists')).rejects.toThrow('Expired');
  expect(logout).not.toHaveBeenCalled();
});
