import { useReloadOnUpdate } from '../../hooks/useReloadOnUpdate';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MAX_SETLIST_NAME_LENGTH } from '../../lib/constants';
import en from '../../../../public/locales/en.json';
import { ApiError } from '../../lib/api';
import { offlineLibrary } from '../../lib/offlineLibrary';
import { SetlistEditView } from '../SetlistEditView';

// Stable mock references: load() is a useCallback over them.
const { api, toast, auth, offline } = vi.hoisted(() => ({
  offline: { readOnly: false, reportSource: vi.fn(), refresh: vi.fn() },
  api: vi.fn(), toast: vi.fn(), auth: { user: null as { id: number } | null },
}));
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => offline }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));
const t = (key: string) => (en as Record<string, string>)[key] ?? key;
const tReplace = (key: string, values: Record<string, string | number>) =>
  t(key).replace(/{(\w+)}/g, (_, name) => String(values[name]));
vi.mock('../../context/I18nContext', () => ({ useI18n: () => ({ t, tReplace }) }));
vi.mock('../../lib/notifications', () => ({ showStatusNotification: toast }));
vi.mock('../../components/SongPicker', () => ({
  SongPicker: ({ opened, onPick }: { opened: boolean; onPick: (song: { id: number; title: string; artist: string }) => void }) =>
    opened ? <button onClick={() => onPick({ id: 9, title: 'Picked', artist: 'Band' })}>pick song</button> : null,
}));

const grace = { song_id: 3, title: 'Grace', artist: '', target_key: null, nashville: 0 };
const cloudSetlist = () => ({
  id: 1, user_id: 1, name: 'Sunday', visibility: 'private', event_date: null,
  entries: [{ ...grace, entry_id: 11, content: '{key: C}\n[C]a', content_override: null }],
});
const stored = () => JSON.parse(localStorage.getItem('cv_local_setlists')!);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  auth.user = null;
  offline.readOnly = false;
  api.mockImplementation((method: string) => Promise.resolve(method === 'GET' ? cloudSetlist() : {}));
  localStorage.setItem('cv_local_setlists', JSON.stringify([{ id: 'local_1', name: 'Mine', entries: [grace] }]));
});

const open = async (setlistId: number | string, name: string) => {
  const navigate = vi.fn();
  render(<SetlistEditView setlistId={setlistId} navigate={navigate} />);
  await screen.findByDisplayValue(name);
  return navigate;
};
const pickSong = () => {
  fireEvent.click(screen.getByRole('button', { name: t('setlist.addSongs') }));
  fireEvent.click(screen.getByRole('button', { name: 'pick song' }));
};
const rename = (from: string, to: string) => {
  const input = screen.getByDisplayValue(from);
  fireEvent.change(input, { target: { value: to } });
  fireEvent.blur(input);
};
const confirmDelete = async () => {
  fireEvent.click(screen.getByRole('button', { name: t('admin.delete') }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
};

const remove = (idx = 0) => fireEvent.click(screen.getAllByRole('button', { name: /^Remove/ })[idx]);
const confirmRemoval = async () => {
  fireEvent.click(within(await screen.findByRole('dialog', { name: t('setlist.removeTitle') })).getByRole('button', { name: 'Remove' }));
};
const play = () => fireEvent.click(screen.getByRole('button', { name: 'Play setlist' }));

it.each([
  { event_date: '2027-01-01', updated_at: '2026-10-15 23:30:00', label: `Event ${new Date(2027, 0, 1).toLocaleDateString()}` },
  { event_date: null, updated_at: '2026-10-15 23:30:00', label: `Updated ${new Date('2026-10-15T23:30:00Z').toLocaleDateString()}` },
  { event_date: null, updated_at: undefined, label: '' },
])('shows read-only date metadata "$label"', async ({ event_date, updated_at, label }) => {
  api.mockResolvedValueOnce({ ...cloudSetlist(), visibility: 'public', username: 'amy', event_date, updated_at });
  render(<SetlistEditView setlistId={1} navigate={vi.fn()} />);
  expect(await screen.findByText('By @amy')).toBeVisible();
  expect(screen.queryAllByText(/^(Event|Updated) /).map(node => node.textContent)).toEqual(label ? [label] : []);
});

describe('cloud setlist', () => {
  beforeEach(() => { auth.user = { id: 1 }; });

  it('adds a picked song with only its id', async () => {
    await open(1, 'Sunday');
    pickSong();
    await waitFor(() => expect(api).toHaveBeenCalledWith('POST', '/api/setlists/1/songs', { song_id: 9 }));
    expect(toast).toHaveBeenCalledWith(t('setlist.songAdded'), 'success');
  });

  it.each(['Cancel', 'Escape'])('keeps the occurrence when dismissed with %s', async how => {
    await open(1, 'Sunday');
    remove();
    expect(api).not.toHaveBeenCalledWith('DELETE', expect.anything());
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: '' })).toBeNull();
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());
    if (how === 'Cancel') fireEvent.click(cancel);
    else await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api).not.toHaveBeenCalledWith('DELETE', expect.anything());
    expect(screen.getByText('Grace')).toBeInTheDocument();
  });

  it('removes only the confirmed second occurrence, preserving the first chart and key', async () => {
    const sl = cloudSetlist();
    const first = { ...sl.entries[0], content_override: '{key: G}\n[G]First', target_key: 'A' };
    api.mockResolvedValueOnce({ ...sl, entries: [first, { ...sl.entries[0], entry_id: 12 }] });
    const navigate = await open(1, 'Sunday');
    remove(1);
    expect(api).not.toHaveBeenCalledWith('DELETE', expect.anything());
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/Grace.*2/);
    expect(dialog).toHaveTextContent(/library/i);
    await confirmRemoval();
    await waitFor(() => expect(screen.getAllByText('Grace')).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole('button', { name: '1. Grace Edited' })).toHaveFocus());
    expect(api.mock.calls.filter(([method]) => method === 'DELETE')).toEqual([['DELETE', '/api/setlists/1/entries/12']]);
    play();
    expect(navigate).toHaveBeenCalledWith('setlist-play', { id: '1', entry: '11' },
      { playback: expect.objectContaining({ entries: [first] }) });
  });

  it('applies a delayed key change to its entry after the previous row is removed', async () => {
    const sl = cloudSetlist();
    const second = { ...sl.entries[0], entry_id: 12, title: 'Second', target_key: 'B' };
    const third = { ...sl.entries[0], entry_id: 13, title: 'Third', target_key: 'F' };
    api.mockResolvedValueOnce({ ...sl, entries: [...sl.entries, second, third] });
    const navigate = await open(1, 'Sunday');
    let finish!: () => void;
    api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Raise key Second (2)' }));
    expect(api).toHaveBeenCalledWith('PUT', '/api/setlists/1/entries/12', { target_key: 'C' });
    remove();
    await confirmRemoval();
    await waitFor(() => expect(screen.queryByText('Grace')).toBeNull());
    await act(async () => finish());
    play();
    expect(navigate).toHaveBeenCalledWith('setlist-play', { id: '1', entry: '12' },
      { playback: expect.objectContaining({ entries: [{ ...second, target_key: 'C' }, third] }) });
  });

  it('refuses a confirmation after the view becomes read-only', async () => {
    const navigate = vi.fn();
    const { rerender } = render(<SetlistEditView setlistId={1} navigate={navigate} />);
    await screen.findByDisplayValue('Sunday');
    remove();
    offline.readOnly = true;
    rerender(<SetlistEditView setlistId={1} navigate={navigate} />);
    await confirmRemoval();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api).not.toHaveBeenCalledWith('DELETE', expect.anything());
    expect(screen.getByText('Grace')).toBeInTheDocument();
  });

  it('waits for removal to succeed and ignores another request while it is pending', async () => {
    await open(1, 'Sunday');
    let finish!: () => void;
    api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    remove();
    await confirmRemoval();
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(screen.getByText('Grace')).toBeVisible();
    remove();
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => finish());
    expect(screen.queryByText('Grace')).toBeNull();
    expect(api.mock.calls.filter(([method]) => method === 'DELETE')).toHaveLength(1);
  });

  it('plays once after a pending blur save, using the last row tapped', async () => {
    const sl = cloudSetlist();
    api.mockResolvedValueOnce({ ...sl, entries: [...sl.entries, { ...sl.entries[0], title: 'Other', entry_id: 12 }] });
    const navigate = await open(1, 'Sunday');
    let finish!: () => void;
    api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    rename('Sunday', 'Easter');
    play();
    fireEvent.click(screen.getByText('Other'));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(navigate).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(api.mock.calls.filter(([method]) => method === 'PUT')).toHaveLength(1);
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith('setlist-play', { id: '1', index: '1', entry: '12' },
      { playback: expect.objectContaining({ name: 'Easter' }) });
  });

  it.each(['', '   ', 'x'.repeat(MAX_SETLIST_NAME_LENGTH + 1)])('blocks invalid names on Play, row and Edit (%s)', async name => {
    const navigate = await open(1, 'Sunday');
    const input = screen.getByRole('textbox', { name: 'Setlist name' });
    fireEvent.change(input, { target: { value: name } });
    for (const control of [screen.getByRole('button', { name: 'Play setlist' }), screen.getByText('Grace'), screen.getByRole('button', { name: /^Edit/ })]) {
      fireEvent.click(control);
      expect(input).toHaveFocus();
      expect(input).toHaveAttribute('aria-invalid', 'true');
      fireEvent.blur(input);
    }
    expect(screen.getByText(name.trim() ? /characters or fewer/ : 'Enter a setlist name')).toBeVisible();
    expect(navigate).not.toHaveBeenCalled();
    expect(api.mock.calls.filter(([method]) => method === 'PUT')).toEqual([]);
  });

  it('avoids rewriting unchanged metadata on blur and restore', async () => {
    await open(1, 'Sunday');
    fireEvent.blur(screen.getByDisplayValue('Sunday'));
    rename('Sunday', ' ');
    await userEvent.click(screen.getByRole('button', { name: 'Restore previous name' }));
    expect(screen.getByDisplayValue('Sunday')).toBeVisible();
    expect(api.mock.calls.filter(([method]) => method === 'PUT')).toEqual([]);
  });

  it('restores the last acknowledged name without discarding a date or visibility change', async () => {
    await open(1, 'Sunday');
    rename('Sunday', 'Easter');
    await screen.findByText('Saved');
    rename('Easter', ' ');
    fireEvent.change(screen.getByLabelText(t('setlist.date')), { target: { value: '2027-02-01' } });
    fireEvent.click(screen.getByLabelText(t('setlist.visibility')));
    fireEvent.click(screen.getByRole('button', { name: 'Restore previous name' }));
    expect(screen.getByDisplayValue('Easter')).toBeVisible();
    await waitFor(() => expect(api).toHaveBeenLastCalledWith('PUT', '/api/setlists/1',
      { name: 'Easter', visibility: 'public', event_date: '2027-02-01' }));
  });

  it('keeps saves ordered and retries the latest draft after a failed save', async () => {
    const navigate = await open(1, 'Sunday');
    let finish!: () => void;
    api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }))
      .mockRejectedValueOnce(new Error('Could not rename'));
    rename('Sunday', 'First');
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    rename('First', 'Second');
    expect(screen.getByText(/Saving/)).toBeVisible();
    expect(api.mock.calls.filter(([method]) => method === 'PUT')).toHaveLength(1);
    await act(async () => finish());
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not rename');
    expect(screen.queryByText('Saved')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Saved');
    expect(api.mock.calls.filter(([method]) => method === 'PUT').map(([, , body]) => body.name)).toEqual(['First', 'Second', 'Second']);
    play();
    expect(navigate).toHaveBeenCalledOnce();
  });

  it('offers Retry for a failed save after a second blur with equivalent whitespace', async () => {
    await open(1, 'Sunday');
    let fail!: () => void;
    api.mockImplementationOnce(() => new Promise<void>((_, reject) => { fail = () => reject(new Error('Rename failed')); }));
    rename('Sunday', 'Easter');
    await waitFor(() => expect(fail).toBeTypeOf('function'));
    rename('Easter', 'Easter ');
    await act(async () => fail());
    expect(api.mock.calls.filter(([method]) => method === 'PUT')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Rename failed');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Saved');
    expect(screen.getByRole('textbox', { name: 'Setlist name' })).toHaveValue('Easter');
  });

  it('keeps a newer trailing space while typing during an equivalent save', async () => {
    await open(1, 'Sunday');
    let finish!: () => void;
    api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    rename('Sunday', ' Easter');
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    const input = screen.getByRole('textbox', { name: 'Setlist name' });
    await userEvent.click(input);
    fireEvent.change(input, { target: { value: 'Easter ' } });
    await act(async () => finish());
    expect(input).toHaveValue('Easter ');
  });

  it('never shows Saved or plays for a superseded draft', async () => {
    const navigate = await open(1, 'Sunday');
    let finish!: () => void;
    api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    rename('Sunday', 'First');
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    play();
    fireEvent.change(screen.getByDisplayValue('First'), { target: { value: 'Next' } });
    await act(async () => finish());
    expect(screen.queryByText('Saved')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('Next')).toBeVisible();
  });

  it('saves the name, visibility and date together', async () => {
    await open(1, 'Sunday');
    rename('Sunday', 'Easter');
    await waitFor(() => expect(api).toHaveBeenCalledWith('PUT', '/api/setlists/1', { name: 'Easter', visibility: 'private', event_date: '' }));
  });

  it.each(['Second draft', 'Sunday'])('protects a rename before blur and while an older rename finishes (%s)', async nextName => {
    const reload = vi.fn();
    const sw = Object.assign(new EventTarget(), { controller: {}, getRegistration: async () => ({ active: {} }) });
    vi.stubGlobal('location', { ...location, reload });
    Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
    try {
      await open(1, 'Sunday');
      renderHook(() => useReloadOnUpdate());
      const input = screen.getByDisplayValue('Sunday');
      fireEvent.change(input, { target: { value: 'First draft' } });
      sw.dispatchEvent(new Event('controllerchange'));
      expect(reload).not.toHaveBeenCalled();
      let finish!: () => void;
      api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
      fireEvent.blur(input);
      await waitFor(() => expect(finish).toBeTypeOf('function'));
      fireEvent.change(input, { target: { value: nextName } });
      await act(async () => finish());
      expect(input).toHaveValue(nextName);
      expect(reload).not.toHaveBeenCalled();
      fireEvent.blur(input);
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    } finally { Reflect.deleteProperty(navigator, 'serviceWorker'); vi.unstubAllGlobals(); }
  });

  it.each([true, false])('waits for the blur save before playing the selected card (save succeeds: %s)', async success => {
    const navigate = await open(1, 'Sunday');
    let finish!: () => void;
    api.mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
      finish = () => success ? resolve() : reject(new Error('Rename failed'));
    }));
    rename('Sunday', 'Christmas');
    fireEvent.click(screen.getByText('Grace'));
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    expect(navigate).not.toHaveBeenCalled();
    await act(async () => finish());
    if (success) {
      expect(navigate).toHaveBeenCalledWith('setlist-play', { id: '1', entry: '11' },
        { playback: expect.objectContaining({ name: 'Christmas' }) });
    } else {
      expect(screen.getByDisplayValue('Christmas')).toBeInTheDocument();
      expect(navigate).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('Rename failed');
    }
  });

  it('deletes after confirming and returns to My Setlists', async () => {
    const navigate = await open(1, 'Sunday');
    await confirmDelete();
    await waitFor(() => expect(api).toHaveBeenCalledWith('DELETE', '/api/setlists/1'));
    await waitFor(() => expect(navigate).toHaveBeenLastCalledWith('setlists', {}, { leave: true }));
  });

  it('reports a failed write with the server message', async () => {
    api.mockImplementation((method: string) => method === 'GET' ? Promise.resolve(cloudSetlist()) : Promise.reject(new Error('Setlist not found')));
    await open(1, 'Sunday');
    remove();
    await confirmRemoval();
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Setlist not found', 'error'));
    expect(toast).toHaveBeenCalledOnce();
    expect(screen.getByText('Grace')).toBeInTheDocument();
  });
});

describe('local setlist', () => {
  it('adds a picked song as a stored entry', async () => {
    await open('local_1', 'Mine');
    pickSong();
    await waitFor(() => expect(stored()[0].entries[1]).toEqual({ song_id: 9, title: 'Picked', artist: 'Band', target_key: null, nashville: 0 }));
    expect(api).not.toHaveBeenCalled();
  });

  it('keeps another tab’s rename when confirming removal and starting playback', async () => {
    const list = { ...stored()[0], entries: [grace, grace] };
    localStorage.setItem('cv_local_setlists', JSON.stringify([list]));
    const navigate = await open('local_1', 'Mine');
    remove(1);
    localStorage.setItem('cv_local_setlists', JSON.stringify([{ ...list, name: 'From another tab' }]));
    await confirmRemoval();
    await waitFor(() => expect(stored()[0].entries).toHaveLength(1));
    play();
    await waitFor(() => expect(navigate).toHaveBeenCalledOnce());
    expect(stored()[0].name).toBe('From another tab');
    expect(screen.getByDisplayValue('From another tab')).toBeVisible();
  });

  it('removes an entry by position', async () => {
    await open('local_1', 'Mine');
    remove();
    await confirmRemoval();
    await waitFor(() => expect(stored()[0].entries).toEqual([]));
    await waitFor(() => expect(screen.getByRole('button', { name: t('setlist.addSongs') })).toHaveFocus());
  });

  it.each(['before', 'during'])('rejects a duplicate reorder %s confirmation and refreshes the rows', async when => {
    const first = { ...grace, target_key: 'A' };
    const second = { ...grace, target_key: 'B' };
    const seed = (entries: typeof first[]) => localStorage.setItem('cv_local_setlists', JSON.stringify([{ id: 'local_1', name: 'Mine', entries }]));
    seed([first, second]);
    await open('local_1', 'Mine');
    if (when === 'before') seed([second, first]);
    remove(1);
    if (when === 'during') seed([second, first]);
    await confirmRemoval();
    await waitFor(() => expect(toast).toHaveBeenCalledWith(t('setlist.removeFailed'), 'error'));
    expect(stored()[0].entries).toEqual([second, first]);
    expect(toast).toHaveBeenCalledOnce();
    remove(1);
    await confirmRemoval();
    await waitFor(() => expect(stored()[0].entries).toEqual([second]));
  });

  it('shows a refused local rename and keeps the draft available for retry', async () => {
    const navigate = await open('local_1', 'Mine');
    localStorage.removeItem('cv_local_setlists');
    rename('Mine', 'New');
    expect(await screen.findByRole('alert')).toHaveTextContent(t('setlist.saveFailed'));
    expect(screen.queryByText('Saved')).toBeNull();
    expect(screen.getByDisplayValue('New')).toBeVisible();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('renames in storage', async () => {
    await open('local_1', 'Mine');
    rename('Mine', 'Renamed');
    await waitFor(() => expect(stored()[0].name).toBe('Renamed'));
  });

  it('reports a full setlist as Failed to add song', async () => {
    localStorage.setItem('cv_local_setlists', JSON.stringify([{ id: 'local_1', name: 'Mine', entries: Array(100).fill(grace) }]));
    await open('local_1', 'Mine');
    pickSong();
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Failed to add song', 'error'));
  }, 15_000); // renders 100 entries; near 5s on CI runners

  it.each<[{ id: number } | null, string]>([[null, 'public-setlists'], [{ id: 1 }, 'setlists']])(
    'deletes and, with user %o, returns to %s (owner decision 4)', async (user, view) => {
      auth.user = user;
      const navigate = await open('local_1', 'Mine');
      await confirmDelete();
      await waitFor(() => expect(navigate).toHaveBeenLastCalledWith(view, {}, { leave: true }));
      expect(stored()).toEqual([]);
    });
});

it('edits the server copy of a cloud setlist, not an older download', async () => {
  auth.user = { id: 1 };
  localStorage.setItem('cv_user', JSON.stringify({ id: 1, sessionId: 't' }));
  vi.spyOn(offlineLibrary, 'getSetlist').mockResolvedValue({ ...cloudSetlist(), name: 'Old name' } as never);
  await open(1, 'Sunday');
  expect(api).toHaveBeenCalledWith('GET', '/api/setlists/1');
  vi.restoreAllMocks();
});

it('moves a repeated song by ID, locks pending changes and focuses the new position', async () => {
  auth.user = { id: 1 };
  const list = cloudSetlist();
  list.entries.push({ ...list.entries[0], entry_id: 12, content: '[D]second' });
  api.mockResolvedValueOnce(list);
  const navigate = await open(1, 'Sunday');
  let finish!: () => void;
  api.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const grip = screen.getByRole('button', { name: 'Move Grace (2)' });
  grip.focus();
  await userEvent.keyboard('{Enter}');
  expect(await screen.findByRole('menuitem', { name: 'Move down' })).toBeDisabled();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(grip).toHaveFocus());
  expect(api).toHaveBeenCalledTimes(1);
  await userEvent.keyboard(' ');
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }));
  expect(api).toHaveBeenLastCalledWith('PUT', '/api/setlists/1/reorder', { entry_ids: [12, 11] });
  expect(screen.getByRole('button', { name: 'Move Grace (1)' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Remove Grace (1)' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Play setlist' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '1. Grace' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Edit Grace (1)' })).toBeDisabled();
  expect(navigate).not.toHaveBeenCalled();
  await act(async () => finish());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Move Grace (1)' })).toHaveFocus());
  expect(screen.getByText('Grace moved to position 1 of 2')).toBeInTheDocument();
  expect(api).toHaveBeenCalledTimes(2);
});

const startCloudMove = async () => {
  auth.user = { id: 1 };
  const list = cloudSetlist();
  list.entries.push({ ...list.entries[0], entry_id: 12, title: 'Other' });
  api.mockResolvedValueOnce(list);
  const navigate = await open(1, 'Sunday');
  let finish!: () => void;
  let reject!: (error: Error) => void;
  api.mockImplementationOnce(() => new Promise<void>((resolve, fail) => { finish = resolve; reject = fail; }));
  await userEvent.click(screen.getByRole('button', { name: 'Move Grace (1)' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Move down' }));
  return { finish, reject, navigate, input: screen.getByDisplayValue('Sunday') };
};

it('keeps focus in a name being edited when a move finishes', async () => {
  const { input, finish } = await startCloudMove();
  await userEvent.type(input, ' draft');
  await act(async () => finish());
  expect(await screen.findByText('Grace moved to position 2 of 2')).toBeInTheDocument();
  expect(input).toHaveFocus();
  expect(api).toHaveBeenCalledTimes(2);
});

it('restores the previous rows without discarding a draft if the move and refresh both fail', async () => {
  const { input, reject, navigate } = await startCloudMove();
  await userEvent.clear(input);
  api.mockRejectedValueOnce(new ApiError('Unavailable', 500));
  await act(async () => reject(new ApiError('Move failed', 500)));
  await waitFor(() => expect(toast).toHaveBeenCalledWith('Move failed', 'error'));
  expect(navigate).not.toHaveBeenCalled();
  expect(input).toHaveValue('');
  expect(await screen.findByRole('button', { name: 'Move Grace (1)' })).toBeEnabled();
  expect(screen.queryByText(/moved to position/)).toBeNull();
});

it.each([403, 404])('leaves the editor if access is lost during reorder recovery (%i)', async status => {
  const { reject, navigate } = await startCloudMove();
  api.mockRejectedValue(new ApiError('Unavailable', status));
  await act(async () => reject(new ApiError('Move failed', 500)));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('setlists', {}, { leave: true }));
});

it('restores the original order after a rejected move and keeps the name draft', async () => {
  auth.user = { id: 1 };
  const list = cloudSetlist();
  list.entries.push({ ...list.entries[0], entry_id: 12, title: 'Other' });
  let recover!: () => void;
  const recovery = new Promise(resolve => { recover = () => resolve(list); });
  api.mockResolvedValueOnce(list).mockRejectedValueOnce(new Error('Move failed')).mockReturnValueOnce(recovery);
  await open(1, 'Sunday');
  fireEvent.change(screen.getByDisplayValue('Sunday'), { target: { value: 'New draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Move Grace (1)' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Move down' }));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(3));
  expect(screen.getByRole('button', { name: 'Remove Other (1)' })).toBeDisabled();
  await act(async () => recover());
  await waitFor(() => expect(toast).toHaveBeenCalledWith('Move failed', 'error'));
  expect(await screen.findByRole('button', { name: 'Move Grace (1)' })).toBeEnabled();
  expect(screen.getByDisplayValue('New draft')).toBeInTheDocument();
  expect(screen.queryByText(/moved to position/)).toBeNull();
});

it('returns focus to a locally moved occurrence and clears its announcement on removal', async () => {
  localStorage.setItem('cv_local_setlists', JSON.stringify([{ id: 'local_1', name: 'Mine', entries: [grace, { ...grace, title: 'Other' }] }]));
  await open('local_1', 'Mine');
  await userEvent.click(screen.getByRole('button', { name: 'Move Other (2)' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Move up' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Move Other (1)' })).toHaveFocus());
  expect(screen.getByText('Other moved to position 1 of 2')).toBeInTheDocument();
  remove();
  await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
  await waitFor(() => expect(stored()[0].entries).toEqual([grace]));
  expect(screen.queryByText(/moved to position/)).toBeNull();
});
