import { render, screen, fireEvent, act, waitFor, cleanup } from '@testing-library/react';
import { Mock } from 'vitest';
import { SetlistPlayView } from '../SetlistPlayView';
import { useSetlistPlayer } from '../../hooks/useSetlistPlayer';
import { showStatusNotification } from '../../lib/notifications';
import { SONG_ERRORS } from '../../../../shared/song-errors.mjs';

// ─── Mocks ──────────────────────────────────────────────────────────

vi.mock('../../components/CodeMirrorEditor', () => import('../../test/codeMirrorMock'));
vi.mock('../../hooks/usePlaybackLayout', () => ({ usePlaybackLayout: () => 'tablet' }));
vi.mock('../../lib/autoFit', () => ({
  autoFit: vi.fn().mockReturnValue({ fontSize: -1, twoCol: true }),
}));

vi.mock('../../hooks/useSetlistPlayer', () => ({
  useSetlistPlayer: vi.fn(),
}));

const apiCall = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useApi', () => ({
  useApi: () => apiCall,
}));

const session = vi.hoisted(() => ({ user: { id: 1 } as { id: number } | null, readOnly: false }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => session }));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => session }));

vi.mock('../../context/I18nContext', () => import('../../test/i18nMock'));

vi.mock('../../lib/notifications', () => ({
  showStatusNotification: vi.fn(),
}));

vi.mock('../../hooks/useSwipe', () => ({
  useSwipe: vi.fn(),
}));

function pressKey(key: string) {
  return fireEvent.keyDown(document.body, { key, shiftKey: key === 'E' });
}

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

describe('SetlistPlayView edit destinations', () => {
  const navigate = vi.fn();
  const repeated = { entry_id: 31, song_id: 42, title: 'Song', content: '[C]Original' };
  const selected = { ...repeated, entry_id: 32, content_override: '[G]Reprise' };
  const setlist = { id: 4, user_id: 1, name: 'Sunday', visibility: 'public', entries: [repeated, selected] };

  beforeEach(() => {
    vi.clearAllMocks();
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist, entry: selected, index: 1, total: 2,
      prev: vi.fn(), next: vi.fn(), exit: vi.fn(), updateEntry: vi.fn(),
      isModified: false, saveOnline: vi.fn(), saveLocal: vi.fn(),
    });
  });

  afterEach(() => {
    session.user = { id: 1 };
    session.readOnly = false;
  });

  async function selectEdit(name: string) {
    fireEvent.click(screen.getByRole('button', { name: 'More display options' }));
    fireEvent.click(await screen.findByRole('menuitem', { name }));
  }

  it('opens the selected occurrence by touch and saves only that entry', async () => {
    render(<SetlistPlayView setlistId={4} navigate={navigate} />);
    await selectEdit('Edit this setlist entry');
    const editor = screen.getByLabelText('Setlist chord sheet');
    expect(editor).toHaveValue('[G]Reprise');
    expect(fireEvent.keyDown(editor, { key: 'e' })).toBe(true);
    fireEvent.change(editor, { target: { value: '[D]Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to Setlist' }));
    await waitFor(() => expect(screen.queryByLabelText('Setlist chord sheet')).toBeNull());
    expect(apiCall).toHaveBeenCalledExactlyOnceWith('PUT', '/api/setlists/4/entries/32', { content_override: '[D]Updated' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('guards the draft before opening the library editor with the same return entry', async () => {
    render(<SetlistPlayView setlistId={4} navigate={navigate} />);
    pressKey('e');
    fireEvent.change(screen.getByLabelText('Setlist chord sheet'), { target: { value: '[D]Unsaved' } });
    await selectEdit('Edit library song');
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Keep editing'));
    expect(screen.getByLabelText('Setlist chord sheet')).toHaveValue('[D]Unsaved');
    await selectEdit('Edit library song');
    fireEvent.click(screen.getByText('Discard'));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('song-edit', { id: '42', back: 'setlist-play', setlist: '4', index: '1', entry: '32' });
    expect(apiCall).not.toHaveBeenCalled();
  });

  it.each([
    ['viewer', true], ['local', true], ['signed out', false], ['private', false], ['not downloaded', false], ['offline', false],
  ] as const)('blocks entry edits by touch and E when %s', async (condition, libraryAllowed) => {
    if (condition === 'viewer') session.user = { id: 2 };
    if (condition === 'signed out') session.user = null;
    if (condition === 'offline') session.readOnly = true;
    const local = condition === 'local';
    const unavailable = condition === 'private' || condition === 'not downloaded';
    const list = local ? { id: 'local_test', name: 'Local', isLocal: true } : setlist;
    const entry = {
      ...selected, entry_id: local ? 'local_1' : selected.entry_id,
      is_private_placeholder: unavailable, not_downloaded: condition === 'not downloaded',
    };
    const player = (useSetlistPlayer as Mock)();
    (useSetlistPlayer as Mock).mockReturnValue({ ...player, entry, setlist: { ...list, entries: [repeated, entry] } });
    render(<SetlistPlayView setlistId={list.id} isLocal={local} navigate={navigate} />);
    pressKey('e');
    pressKey('E');
    expect(screen.queryByLabelText('Setlist chord sheet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More display options' }));
    await screen.findByRole('menu');
    expect(screen.queryByRole('menuitem', { name: 'Edit this setlist entry' })).toBeNull();
    expect(!!screen.queryByRole('menuitem', { name: 'Edit library song' })).toBe(libraryAllowed);
    expect(apiCall).not.toHaveBeenCalled();
  });
});

describe('SetlistPlayView inline editor save as version', () => {
  const updateEntry = vi.fn();

  function renderEditor(text: string, button: string | null = 'Save as New Version') {
    const entries = [6, 7, 8].map(entry_id => ({ entry_id, song_id: 42, title: 'Song', content: '{title: Song}\n[C]a' }));
    (useSetlistPlayer as Mock).mockReturnValue({
      setlist: { id: 4, user_id: 1, name: 'Sunday', entries },
      entry: entries[1], index: 1, total: entries.length,
      prev: vi.fn(), next: vi.fn(), exit: vi.fn(), updateEntry,
      isModified: false, saveOnline: vi.fn(), saveLocal: vi.fn(),
    });
    render(<SetlistPlayView setlistId={4} navigate={vi.fn()} />);
    pressKey('e');
    fireEvent.change(screen.getByLabelText('Setlist chord sheet'), { target: { value: text } });
    if (button) fireEvent.click(screen.getByRole('button', { name: button }));
    return (useSetlistPlayer as Mock).mock.results[0].value;
  }

  beforeEach(() => { vi.clearAllMocks(); apiCall.mockResolvedValue({ id: 99 }); });

  it.each([['ArrowRight', 'next'], ['ArrowLeft', 'prev']])('guards %s and preserves the draft on dismissal', async (key, action) => {
    const player = renderEditor('[D]Unsaved', null);
    const press = () => pressKey(key);
    press();
    press();
    expect(player[action]).not.toHaveBeenCalled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByText('Keep editing'));
    expect(screen.getByTestId('editor')).toHaveValue('[D]Unsaved');
    press();
    fireEvent.click(screen.getByText('Discard'));
    expect(player[action]).toHaveBeenCalledTimes(1);
    expect(apiCall).not.toHaveBeenCalled();
  });

  it('guards Cancel and Escape until undo restores the original', () => {
    renderEditor('[D]Unsaved', null);
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByText('Keep editing'));
    const escape = () => pressKey('Escape');
    escape();
    fireEvent.click(screen.getByText('Keep editing'));
    fireEvent.change(screen.getByTestId('editor'), { target: { value: '{title: Song}\n[C]a' } });
    escape();
    expect(screen.queryByTestId('editor')).toBeNull();
  });

  it('holds navigation through a slow save and protects the draft after a failed save', async () => {
    let reject!: (error: Error) => void;
    apiCall.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    const player = renderEditor('[D]Unsaved', 'Save to Setlist');
    const next = () => pressKey('ArrowRight');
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
    fireEvent.click(screen.getByText('Save as New Version'));
    await waitFor(() => expect(updateEntry).toHaveBeenCalledTimes(1));
    expect(apiCall.mock.calls.map(call => call[0])).toEqual(['POST', 'PUT', 'PUT']);
    expect(apiCall.mock.calls[2]).toEqual(apiCall.mock.calls[1]);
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
    renderEditor('{title: Song}\n[C]a', null);
    pressKey('Escape');
    expect(pressKey(key)).toBe(false);
    expect(screen.getByLabelText('Setlist chord sheet')).toHaveValue('{title: Song}\n[C]a');
  });

  it('saves the edit to this setlist only and closes the editor', async () => {
    renderEditor('{title: Song}\n[D]edited', 'Save to Setlist');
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
