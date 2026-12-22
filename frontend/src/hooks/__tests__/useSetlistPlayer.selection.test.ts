import { parseHash, type PlaybackRouteHandler } from '../../lib/routes';
import { createRef, StrictMode } from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSetlistPlayer } from '../useSetlistPlayer';
import type { Setlist, SetlistEntry } from '../../types';

const { getSetlistForViewer, offline } = vi.hoisted(() => ({
  getSetlistForViewer: vi.fn(), offline: { state: { removedSongs: [] as number[], removedSetlists: [] as number[], publicSetlistDenials: {} as Record<string, { revision: number; denied: boolean }> } },
}));
vi.mock('../useLibraryRead', () => ({ useLibraryRead: () => ({ getSetlistForViewer }) }));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => offline, useOfflineActivity: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 } }) }));

const entry = (entry_id: number, song_id: number, target_key: string): SetlistEntry => ({
  entry_id, song_id, target_key, title: 'Song ' + song_id, artist: '', content: '[C]original',
  content_override: '[C]custom', nashville: 0, bpm: null, youtube_url: null, language: 'en',
});
const a = entry(31, 2, 'C'), b = entry(32, 2, 'D'), c = entry(33, 3, 'E');
const list = (entries: SetlistEntry[]): Setlist => ({ id: 7, user_id: 1, entries, name: 'Set', visibility: 'private', event_date: null });
const navigate = vi.fn();

beforeEach(() => {
  offline.state = { removedSongs: [], removedSetlists: [], publicSetlistDenials: {} };
  getSetlistForViewer.mockReset().mockResolvedValue(list([a, b]));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => { history.replaceState(null, '', '/'); vi.restoreAllMocks(); });

it('plays the selected occurrence followed by the displayed order after Strict Mode setup', async () => {
  const playback = list([b, c, a]);
  const { result, rerender } = renderHook(() => useSetlistPlayer({ setlistId: 7, initialEntry: '32', playback, navigate }), { wrapper: StrictMode });
  await waitFor(() => expect(result.current.entry?.entry_id).toBe(32));
  expect(result.current.entry?.target_key).toBe('D');
  act(() => result.current.next());
  expect(result.current.entry?.entry_id).toBe(33);
  expect(location.hash).toBe('#setlist/7/play/1?entry=33');
  act(() => result.current.updateEntry({ _font: 2, target_key: 'F' }));
  offline.state.removedSongs = [2];
  rerender();
  expect(result.current.entry).toMatchObject({ entry_id: 33, _font: 2, target_key: 'F' });
  for (const removed of result.current.setlist!.entries.filter(e => e.song_id === 2)) {
    expect(removed).toMatchObject({ is_private_placeholder: true, title: '[Private Song]', key: '', tags: null, username: '', content_override: null, content: '', target_key: null });
  }
  // Disabling the download in another tab clears its persisted markers.
  offline.state.removedSongs = [];
  rerender();
  act(() => result.current.prev());
  expect(result.current.entry?.is_private_placeholder).toBe(true);
  expect(location.hash).toBe('#setlist/7/play?entry=32');
  expect(getSetlistForViewer).not.toHaveBeenCalled();
});

it('honors a newer positional link while the initial setlist is loading', async () => {
  const playbackRoute = createRef<PlaybackRouteHandler>();
  const { result } = renderHook(() => useSetlistPlayer({ setlistId: 7, navigate, playbackRoute }));
  act(() => { playbackRoute.current?.(parseHash('#setlist/7/play/1')); });
  await waitFor(() => expect(result.current.entry).not.toBeNull());
  expect(result.current.entry?.entry_id).toBe(32);
});

it('retains the Back destination when stepping between repeated songs', async () => {
  history.replaceState({ from: '#setlist/7' }, '', '#setlist/7/play?entry=31');
  const { result } = renderHook(() => useSetlistPlayer({ setlistId: 7, navigate }));
  await waitFor(() => expect(result.current.entry?.entry_id).toBe(31));
  act(() => result.current.next());
  expect(history.state).toEqual({ from: '#setlist/7' });
  expect(location.hash).toBe('#setlist/7/play/1?entry=32');
});

it('resolves a direct hash by entry ID and asks for a fresh copy for a newly added entry', async () => {
  getSetlistForViewer.mockImplementation((_id, options) => Promise.resolve(list(options?.fresh ? [a, b, c] : [a, b])));
  const playbackRoute = createRef<PlaybackRouteHandler>();
  const { result } = renderHook(() => useSetlistPlayer({ setlistId: 7, initialEntry: '32', navigate, playbackRoute }));
  await waitFor(() => expect(result.current.entry?.entry_id).toBe(32));
  act(() => {
    history.replaceState(null, '', '#setlist/7/play?entry=33');
    playbackRoute.current?.(parseHash(location.hash));
  });
  await waitFor(() => expect(result.current.entry?.entry_id).toBe(33));
  expect(result.current.index).toBe(2);
});

it('never plays the positional fallback for a removed entry, including offline', async () => {
  vi.stubGlobal('navigator', Object.create(navigator, { onLine: { value: false } }));
  try {
    const { result } = renderHook(() => useSetlistPlayer({ setlistId: 7, initialEntry: '99', navigate }));
    await waitFor(() => expect(result.current.missingEntry).toBe(true));
    expect(result.current.entry).toBeNull();
    expect(getSetlistForViewer).toHaveBeenCalledTimes(1);
    act(() => result.current.exit());
    expect(navigate).toHaveBeenCalledWith('setlist-edit', { id: '7' });
  } finally { vi.unstubAllGlobals(); }
});

it('withdraws a setlist revoked during playback until the server authorizes a replacement', async () => {
  const playback = list([a]);
  const { result, rerender } = renderHook(() => useSetlistPlayer({ setlistId: 7, playback, navigate }));
  await waitFor(() => expect(result.current.entry?.entry_id).toBe(31));
  let resolve!: (sl: Setlist) => void;
  getSetlistForViewer.mockReturnValue(new Promise<Setlist>(r => { resolve = r; }));
  offline.state.removedSetlists = [7];
  rerender();
  expect(result.current.entry).toBeNull();
  await act(async () => resolve(list([c])));
  expect(result.current.entry?.entry_id).toBe(33);
  offline.state.removedSetlists = [];
  rerender();
  await act(async () => {});
  expect(result.current.entry?.entry_id).toBe(33);
});

it('withdraws an authorized public replacement on a later public denial', async () => {
  offline.state.removedSetlists = [7];
  offline.state.publicSetlistDenials = { '7': { revision: 1, denied: false } };
  getSetlistForViewer.mockResolvedValueOnce(list([c]));
  const { result, rerender } = renderHook(() => useSetlistPlayer({ setlistId: 7, navigate }));
  await waitFor(() => expect(result.current.entry?.entry_id).toBe(33));
  getSetlistForViewer.mockRejectedValue(new Error('Setlist not found'));
  offline.state.publicSetlistDenials = { '7': { revision: 2, denied: true } };
  rerender();
  expect(result.current.entry).toBeNull();
  await waitFor(() => expect(result.current.loadError).toBe('Setlist not found'));
  expect(getSetlistForViewer).toHaveBeenCalledTimes(2);
});

it.each([
  ['#setlist/7/play/99', 32, '#setlist/7/play/1?entry=32'],
  ['#setlist/7/play', 31, '#setlist/7/play?entry=31'],
] as const)('checks %s against the loaded entries before replacing an entry link', async (hash, expectedId, expectedHash) => {
  const playbackRoute = createRef<PlaybackRouteHandler>();
  const { result } = renderHook(() => useSetlistPlayer({ setlistId: 7, initialEntry: '32', navigate, playbackRoute }));
  act(() => {
    history.replaceState(null, '', hash);
    playbackRoute.current?.(parseHash(hash));
  });
  await waitFor(() => expect(result.current.setlist).not.toBeNull());
  expect(result.current.entry?.entry_id).toBe(expectedId);
  expect(location.hash).toBe(expectedHash);
});
