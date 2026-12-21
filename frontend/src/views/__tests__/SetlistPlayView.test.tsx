import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import { Mock } from 'vitest';
import { SetlistPlayView } from '../SetlistPlayView';
import { useSetlistPlayer } from '../../hooks/useSetlistPlayer';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { showStatusNotification } from '../../lib/notifications';
import { SONG_ERRORS } from '../../../../shared/song-errors.mjs';

// ─── Mocks ──────────────────────────────────────────────────────────

vi.mock('../../components/CodeMirrorEditor', () => import('../../test/codeMirrorMock'));
vi.mock('../../hooks/usePlaybackLayout', () => ({ usePlaybackLayout: () => 'tablet' }));
vi.mock('../../lib/chords', async () => {
  const actual = await vi.importActual('../../lib/chords');
  return {
    ...actual,
    autoFit: vi.fn().mockReturnValue({ fontSize: -1, twoCol: true }),
  };
});

vi.mock('../../hooks/useSetlistPlayer', () => ({
  useSetlistPlayer: vi.fn(),
}));

const apiCall = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useApi', () => ({
  useApi: () => apiCall,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 } }),
}));

vi.mock('../../context/I18nContext', () => ({
  useI18n: () => ({ t: (k: string) => k }),
}));

vi.mock('../../lib/notifications', () => ({
  showStatusNotification: vi.fn(),
}));

vi.mock('../../hooks/useSwipe', () => ({
  useSwipe: vi.fn(),
}));

vi.mock('../../hooks/useKeyboardShortcuts', () => ({
  useKeyboardShortcuts: vi.fn(),
}));

describe('SetlistPlayView Auto-Fit', () => {
  const navigate = vi.fn();
  const mockUpdateEntry = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 1, title: 'Test Setlist', entries: [{ entry_id: 1, title: 'Song 1', content: 'C G' }, { entry_id: 2, title: 'Song 2', content: 'D A' }] },
      entry: { entry_id: 1, title: 'Song 1', content: 'C G' },
      index: 0,
      total: 2,
      goTo: vi.fn(),
      prev: vi.fn(),
      next: vi.fn(),
      exit: vi.fn(),
      updateEntry: mockUpdateEntry,
      isModified: false,
      saveOnline: vi.fn(),
      saveLocal: vi.fn(),
    });
  });

  it('applies the fitted layout as a session override', () => {
    render(<SetlistPlayView setlistId={1} navigate={navigate} />);

    fireEvent.click(screen.getByTitle(/Auto-fit for this screen/));

    // autoFit is mocked to return { fontSize: -1, twoCol: true }
    expect(mockUpdateEntry).toHaveBeenCalledWith(expect.objectContaining({ _font: -1 }));
  });
});

describe('SetlistPlayView edit song', () => {
  it('opens the song editor from the More menu and comes back to the same song', async () => {
    const navigate = vi.fn();
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 4, entries: [] },
      entry: { entry_id: 1, song_id: 42, title: 'Song 3', content: 'C G' },
      index: 2,
      total: 5,
      prev: vi.fn(), next: vi.fn(), exit: vi.fn(), updateEntry: vi.fn(),
      isModified: false, saveOnline: vi.fn(), saveLocal: vi.fn(),
    });
    render(<SetlistPlayView setlistId={4} navigate={navigate} />);

    fireEvent.click(screen.getByRole('button', { name: 'More display options' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit song' }));

    expect(navigate).toHaveBeenCalledWith('song-edit', { id: '42', back: 'setlist-play', setlist: '4', index: '2', entry: '1' });
  });
});

describe('SetlistPlayView inline editor save as version', () => {
  const updateEntry = vi.fn();

  function renderEditor(text: string, button: string | null = 'setlist.saveAsVersion') {
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 4, entries: [] },
      entry: { entry_id: 7, song_id: 42, title: 'Song', content: '{title: Song}\n[C]a' },
      index: 1, total: 3,
      prev: vi.fn(), next: vi.fn(), exit: vi.fn(), updateEntry,
      isModified: false, saveOnline: vi.fn(), saveLocal: vi.fn(),
    });
    render(<SetlistPlayView setlistId={4} navigate={vi.fn()} />);
    const shortcuts = (useKeyboardShortcuts as Mock).mock.lastCall![0];
    act(() => shortcuts.e(new KeyboardEvent('keydown', { key: 'e' })));
    fireEvent.change(screen.getByLabelText('Setlist chord sheet'), { target: { value: text } });
    if (button) fireEvent.click(screen.getByRole('button', { name: button }));
    return (useSetlistPlayer as Mock).mock.results[0].value;
  }

  beforeEach(() => { vi.clearAllMocks(); apiCall.mockResolvedValue({ id: 99 }); });

  it.each([['ArrowRight', 'next'], ['ArrowLeft', 'prev']])('guards %s and preserves the draft on dismissal', async (key, action) => {
    const player = renderEditor('[D]Unsaved', null);
    const press = () => act(() => (useKeyboardShortcuts as Mock).mock.lastCall![0][key](new KeyboardEvent('keydown')));
    press();
    press();
    expect(player[action]).not.toHaveBeenCalled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByText('setlist.keepEditing'));
    expect(screen.getByTestId('editor')).toHaveValue('[D]Unsaved');
    press();
    fireEvent.click(screen.getByText('setlist.discard'));
    expect(player[action]).toHaveBeenCalledTimes(1);
    expect(apiCall).not.toHaveBeenCalled();
  });

  it('guards Cancel and Escape until undo restores the original', () => {
    renderEditor('[D]Unsaved', null);
    fireEvent.click(screen.getByText('songEdit.cancel'));
    fireEvent.click(screen.getByText('setlist.keepEditing'));
    const escape = () => act(() => (useKeyboardShortcuts as Mock).mock.lastCall![0].Escape());
    escape();
    fireEvent.click(screen.getByText('setlist.keepEditing'));
    fireEvent.change(screen.getByTestId('editor'), { target: { value: '{title: Song}\n[C]a' } });
    escape();
    expect(screen.queryByTestId('editor')).toBeNull();
  });

  it('holds navigation through a slow save and protects the draft after a failed save', async () => {
    let reject!: (error: Error) => void;
    apiCall.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    const player = renderEditor('[D]Unsaved', 'setlist.saveToSetlist');
    const next = () => act(() => (useKeyboardShortcuts as Mock).mock.lastCall![0].ArrowRight(new KeyboardEvent('keydown')));
    next();
    expect(player.next).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => reject(new Error('Save failed')));
    next();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('editor')).toHaveValue('[D]Unsaved');
  });

  it.each(['POST', 'PUT'])('stops a version save if the editor is removed during %s', async pending => {
    let finish!: (value: { id: number }) => void;
    if (pending === 'PUT') apiCall.mockResolvedValueOnce({ id: 99 });
    apiCall.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    renderEditor('{title: Song}\n[D]changed');
    await waitFor(() => expect(apiCall).toHaveBeenCalledWith(pending, expect.anything(), expect.anything()));
    cleanup();
    await act(async () => finish({ id: 99 }));
    expect(apiCall).toHaveBeenCalledTimes(pending === 'POST' ? 1 : 2);
    expect(updateEntry).not.toHaveBeenCalled();
    expect(showStatusNotification).not.toHaveBeenCalled();
  });

  it('retries just the override when the version was already created', async () => {
    apiCall.mockResolvedValueOnce({ id: 99 }).mockRejectedValueOnce(new Error('Save failed'));
    renderEditor('{title: Song}\n[D]changed');
    await waitFor(() => expect(showStatusNotification).toHaveBeenCalledWith('Save failed', 'error'));
    fireEvent.click(screen.getByText('setlist.saveAsVersion'));
    await waitFor(() => expect(updateEntry).toHaveBeenCalledTimes(1));
    expect(apiCall.mock.calls.map(call => call[0])).toEqual(['POST', 'PUT', 'PUT']);
  });

  it('saves chords over lyrics as ChordPro with a key', async () => {
    renderEditor('{title: Song}\nG       C\nAmazing grace');
    await waitFor(() => expect(updateEntry).toHaveBeenCalled());
    const saved = updateEntry.mock.calls[0][0].content_override;
    expect(saved).toMatch(/^\{key: G\}\n\{title: Song\}/);
    expect(saved).toContain('[G]Amazing');
    expect(apiCall).toHaveBeenCalledWith('POST', '/api/songs/42/version', { content: saved });
    expect(apiCall).toHaveBeenCalledWith('PUT', '/api/setlists/4/entries/7', { content_override: saved });
  });

  it.each(['e', 'E'])('opening the editor with %s keeps the key out of the sheet', (key) => {
    renderEditor('{title: Song}\n[C]a');
    const shortcuts = (useKeyboardShortcuts as Mock).mock.lastCall![0];
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    act(() => shortcuts[key](event));
    expect(event.defaultPrevented).toBe(true);
  });

  it('saves the edit to this setlist only and closes the editor', async () => {
    renderEditor('{title: Song}\n[D]edited', 'setlist.saveToSetlist');
    await waitFor(() => expect(updateEntry).toHaveBeenCalledWith({ content_override: '{title: Song}\n[D]edited' }));
    expect(apiCall).toHaveBeenCalledWith('PUT', '/api/setlists/4/entries/7', { content_override: '{title: Song}\n[D]edited' });
    expect(apiCall).not.toHaveBeenCalledWith('POST', expect.anything(), expect.anything());
    await waitFor(() => expect(screen.queryByLabelText('Setlist chord sheet')).not.toBeInTheDocument());
  });

  it('rejects an invalid tempo without saving', async () => {
    renderEditor('{title: Song}\n{tempo: 120bpm}\n[C]a');
    await waitFor(() => expect(showStatusNotification).toHaveBeenCalledWith(SONG_ERRORS.bpmRange, 'error'));
    expect(apiCall).not.toHaveBeenCalled();
  });
});
