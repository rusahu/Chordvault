import * as offline from '../../context/OfflineContext';
import { act, fireEvent, renderHook, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowseView } from '../BrowseView';
import { MySongsView } from '../MySongsView';
import { SetlistsView } from '../SetlistsView';
import { PublicSetlistsView } from '../PublicSetlistsView';
import { AuthProvider, useAuth } from '../../context/AuthContext';

const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn() }));
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));
vi.mock('../../context/I18nContext', () => ({ useI18n: () => ({ t: (s: string) => s }) }));
vi.mock('../../lib/notifications', () => ({ showStatusNotification: toast }));
const user = { id: 1, username: 'demo', role: 'admin', sessionId: 'fake' };
const navigate = vi.fn();
const cases = [
  { View: BrowseView, prefix: 'cv_browse', path: '/api/songs/public' },
  { View: MySongsView, prefix: 'cv_mysongs', path: '/api/songs' },
  { View: SetlistsView, prefix: 'cv_setlists', path: '/api/setlists' },
  { View: PublicSetlistsView, prefix: 'cv_publicsetlists', path: '/api/setlists/public' },
];
const data = { songs: [], setlists: [{ id: 1, name: 'Sunday', song_count: 1, username: 'demo' }], page: 1, totalPages: 1 };

beforeEach(() => {
  navigate.mockClear();
  sessionStorage.clear(); localStorage.clear();
  localStorage.setItem('cv_user', JSON.stringify(user));
  api.mockReset().mockResolvedValue(data); toast.mockReset();
});

for (const { View, prefix, path } of cases) {
  describe(prefix, () => {
    const mount = () => render(<AuthProvider><View navigate={navigate} /></AuthProvider>);
    it('retains successful raw searches, discards drafts and failed submissions, and clears', async () => {
      sessionStorage.setItem(`${prefix}_query`, '恩典 Grace');
      const view = mount();
      await waitFor(() => expect(api).toHaveBeenCalledWith('GET', expect.stringContaining('q=%E6%81%A9%E5%85%B8%20Grace')));
      const input = screen.getByRole('searchbox');
      fireEvent.change(input, { target: { value: 'unfinished' } });
      expect(sessionStorage.getItem(`${prefix}_query`)).toBe('恩典 Grace');
      view.unmount(); mount();
      expect(screen.getByRole('searchbox')).toHaveValue('恩典 Grace');
      await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
      api.mockRejectedValueOnce(new Error('Search failed'));
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'failed' } });
      fireEvent.click(screen.getByRole('button', { name: 'songs.search' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Search failed');
      expect(sessionStorage.getItem(`${prefix}_query`)).toBe('恩典 Grace');
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Holy' } });
      fireEvent.click(screen.getByRole('button', { name: 'songs.search' }));
      await waitFor(() => expect(sessionStorage.getItem(`${prefix}_query`)).toBe('Holy'));
      fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
      await waitFor(() => expect(sessionStorage.getItem(`${prefix}_query`)).toBe(''));
    });

    it.each(['', 'wat', '0', '-1', '1.5', 'Infinity', '2junk'])('normalizes invalid stored page %s', async value => {
      sessionStorage.setItem(`${prefix}_page`, value);
      mount();
      await waitFor(() => expect(api).toHaveBeenCalledWith('GET', `${path}?page=1&limit=20`));
    });

    it('uses a valid legacy page and saves the server-normalized page', async () => {
      sessionStorage.setItem(`${prefix}_page`, '4');
      mount();
      await waitFor(() => expect(api).toHaveBeenCalledWith('GET', `${path}?page=4&limit=20`));
      await waitFor(() => expect(sessionStorage.getItem(`${prefix}_page`)).toBe('1'));
    });

    it('does not restore old searches when a request finishes after an account change', async () => {
      let complete!: (value: typeof data) => void;
      api.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
      sessionStorage.setItem(`${prefix}_query`, 'old identity');
      function Harness() {
        const { user, login, logout } = useAuth();
        return <><button onClick={() => { logout(); login({ id: 2, username: 'second', role: 'user', sessionId: 'next' }); }}>Switch account</button><View key={user?.id ?? 'guest'} navigate={navigate} /></>;
      }
      render(<AuthProvider><Harness /></AuthProvider>);
      await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
      fireEvent.click(screen.getByRole('button', { name: 'Switch account' }));
      await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
      await act(async () => complete(data));
      expect(sessionStorage.getItem(`${prefix}_query`)).not.toBe('old identity');
      expect(screen.getByRole('searchbox')).toHaveValue('');
    });
  });
}

for (const { View, prefix, path } of cases.filter(c => c.prefix.includes('setlists'))) {
  it(`${prefix} retains hidden date filters and saves visibility immediately`, async () => {
    sessionStorage.setItem(`${prefix}_date_from`, '2026-10-01');
    sessionStorage.setItem(`${prefix}_date_to`, '2026-10-31');
    sessionStorage.setItem(`${prefix}_show_dates`, 'false');
    render(<AuthProvider><View navigate={navigate} /></AuthProvider>);
    await waitFor(() => expect(api).toHaveBeenCalledWith('GET', `${path}?date_from=2026-10-01&date_to=2026-10-31&page=1&limit=20`));
    expect(screen.queryByLabelText('From')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Filter by date' }));
    expect(sessionStorage.getItem(`${prefix}_show_dates`)).toBe('true');
    expect(screen.getByLabelText('From')).toHaveValue('2026-10-01');
    api.mockRejectedValueOnce(new Error('Date search failed'));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-09-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Date search failed');
    expect(api).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(`${prefix}_date_from`)).toBe('2026-10-01');
  });
}

it('preserves raw language and immediate filter visibility', async () => {
  sessionStorage.setItem('cv_browse_lang', 'zh');
  render(<AuthProvider><BrowseView navigate={navigate} /></AuthProvider>);
  await waitFor(() => expect(api).toHaveBeenCalledWith('GET', '/api/songs/public?language=zh&page=1&limit=20'));
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
  expect(sessionStorage.getItem('cv_browse_show_filters')).toBe('true');
  fireEvent.change(screen.getByRole('combobox', { name: 'songs.language' }), { target: { value: 'en' } });
  await waitFor(() => expect(sessionStorage.getItem('cv_browse_lang')).toBe('en'));
});

it('rechecks the stored account on focus without replacing an unchanged user', async () => {
  let current: ReturnType<typeof useAuth>['user'] = null;
  function Probe() { current = useAuth().user; return <span>{current?.username || 'signed out'}</span>; }
  render(<AuthProvider><Probe /></AuthProvider>);
  const before = current;
  fireEvent.focus(window);
  expect(current).toBe(before);
  localStorage.removeItem('cv_user');
  fireEvent.focus(window);
  expect(await screen.findByText('signed out')).toBeInTheDocument();
});

it('browse restores the saved tag filter and sends it', async () => {
  sessionStorage.setItem('cv_browse_tags', 'christmas,kids');
  sessionStorage.setItem('cv_browse_show_filters', 'true');
  render(<AuthProvider><BrowseView navigate={navigate} /></AuthProvider>);
  await waitFor(() => expect(api).toHaveBeenCalledWith('GET', '/api/songs/public?tags=christmas%2Ckids&page=1&limit=20'));
  expect(screen.getByRole('combobox', { name: 'songs.tags' }).parentElement).toHaveTextContent('christmaskids');
});

it('browse saves a picked tag and keeps it when the language changes', async () => {
  sessionStorage.setItem('cv_browse_show_filters', 'true');
  render(<AuthProvider><BrowseView navigate={navigate} /></AuthProvider>);
  await userEvent.type(screen.getByRole('combobox', { name: 'songs.tags' }), 'kids');
  await userEvent.click(await screen.findByRole('option', { name: 'kids' }));
  await waitFor(() => expect(sessionStorage.getItem('cv_browse_tags')).toBe('kids'));
  fireEvent.change(screen.getByRole('combobox', { name: 'songs.language' }), { target: { value: 'zh' } });
  await waitFor(() => expect(api).toHaveBeenLastCalledWith('GET', '/api/songs/public?language=zh&tags=kids&page=1&limit=20'));
});

it('signed out, a saved tag alone keeps the hero hidden and the Filters button filled', async () => {
  localStorage.removeItem('cv_user');
  sessionStorage.setItem('cv_browse_tags', 'kids');
  render(<AuthProvider><BrowseView navigate={navigate} /></AuthProvider>);
  await waitFor(() => expect(api).toHaveBeenCalledWith('GET', '/api/songs/public?tags=kids&page=1&limit=20'));
  expect(screen.getByRole('searchbox')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Filters' })).toHaveAttribute('data-variant', 'filled');
});

describe('empty Browse results', () => {
  const mount = () => render(<AuthProvider><BrowseView navigate={navigate} /></AuthProvider>);
  const reset = () => screen.getByRole('button', { name: 'songs.clearSearchAndFilters' });

  it.each([['query', 'quasars'], ['lang', 'zh'], ['tags', 'kids']])('offers recovery for a saved %s with filters collapsed', async (key, value) => {
    localStorage.removeItem('cv_user');
    sessionStorage.setItem(`cv_browse_${key}`, value);
    mount();
    await screen.findByText('songs.noMatches');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(reset());
    expect(await screen.findByText('hero.tagline')).toBeInTheDocument();
    expect(api).toHaveBeenLastCalledWith('GET', '/api/songs/public?page=1&limit=20');
    expect(sessionStorage.getItem(`cv_browse_${key}`)).toBe('');
  });

  it('keeps a draft visible when the initial unfiltered guest response is empty', async () => {
    localStorage.removeItem('cv_user');
    mount();
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'unfinished' } });
    await screen.findByText('songs.noPublicSongs');
    expect(input).toHaveValue('unfinished');
    expect(screen.queryByText('songs.clearSearchAndFilters')).not.toBeInTheDocument();
    expect(sessionStorage.getItem('cv_browse_query')).toBe('');
  });

  it('clears only text from the field, then resets all filters once without closing them', async () => {
    sessionStorage.setItem('cv_browse_query', 'quasars');
    sessionStorage.setItem('cv_browse_lang', 'zh');
    sessionStorage.setItem('cv_browse_tags', 'kids');
    sessionStorage.setItem('cv_browse_show_filters', 'true');
    mount();
    await screen.findByText('songs.noMatches');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(sessionStorage.getItem('cv_browse_query')).toBe(''));
    expect(api).toHaveBeenLastCalledWith('GET', '/api/songs/public?language=zh&tags=kids&page=1&limit=20');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'unfinished' } });
    api.mockClear();
    fireEvent.click(reset());
    await screen.findByText('songs.noPublicSongs');
    expect(api).toHaveBeenCalledExactlyOnceWith('GET', '/api/songs/public?page=1&limit=20');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'songs.language' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'songs.tags' }).parentElement).not.toHaveTextContent('kids');
    expect(sessionStorage.getItem('cv_browse_lang')).toBe('');
    expect(sessionStorage.getItem('cv_browse_tags')).toBe('');
  });

  it('hides empty states while resetting and restores the last successful filters after failure', async () => {
    sessionStorage.setItem('cv_browse_query', 'quasars');
    sessionStorage.setItem('cv_browse_lang', 'zh');
    sessionStorage.setItem('cv_browse_tags', 'kids');
    const view = mount();
    await screen.findByText('songs.noMatches');
    let fail!: (error: Error) => void;
    api.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
    fireEvent.click(reset());
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('songs.noMatches')).not.toBeInTheDocument();
    expect(screen.queryByText('songs.noPublicSongs')).not.toBeInTheDocument();
    await act(async () => fail(new Error('Search failed')));
    expect(await screen.findByRole('alert')).toHaveTextContent('Search failed');
    expect(screen.queryByText('songs.noMatches')).not.toBeInTheDocument();
    expect(screen.queryByText('songs.noPublicSongs')).not.toBeInTheDocument();
    view.unmount();
    mount();
    await screen.findByText('songs.noMatches');
    expect(api).toHaveBeenLastCalledWith('GET', '/api/songs/public?q=quasars&language=zh&tags=kids&page=1&limit=20');
  });
});

it('keeps unsent text visible while a local revision reloads the submitted search', async ({ onTestFinished }) => {
  const defaults = renderHook(offline.useOffline).result.current;
  const context = vi.spyOn(offline, 'useOffline').mockReturnValue(defaults);
  onTestFinished(() => { context.mockRestore(); });
  sessionStorage.setItem('cv_mysongs_query', 'grace');
  const view = render(<AuthProvider><MySongsView navigate={navigate} /></AuthProvider>);
  await screen.findByText('songs.noMatches');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'draft' } });
  context.mockReturnValue({ ...defaults, state: {
    id: 'current', accountId: 1, enabled: true, epoch: 'a', requestSerial: 0, revision: null, localRevision: 1,
    checkedAt: null, contractVersion: null, downloadedAt: null, songCount: 0, setlistCount: 0,
  } });
  view.rerender(<AuthProvider><MySongsView navigate={navigate} /></AuthProvider>);
  await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
  expect(api).toHaveBeenLastCalledWith('GET', '/api/songs?q=grace&page=1&limit=20');
  expect(screen.getByRole('searchbox')).toHaveValue('draft');
});

it('filters guest setlists immediately and keeps Play local', () => {
  localStorage.removeItem('cv_user');
  localStorage.setItem('cv_local_setlists', JSON.stringify(['Sunday', 'Practice'].map((name, i) =>
    ({ id: 'local_' + i, name, entries: [{ song_id: 7, title: 'Song' }] }))));
  render(<AuthProvider><SetlistsView navigate={navigate} /></AuthProvider>);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'prac' } });
  expect(screen.queryByText('Sunday')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'setlist.play Practice' }));
  expect(navigate).toHaveBeenCalledWith('setlist-play', { id: 'local_1', local: '1' });
  expect(api).not.toHaveBeenCalled();
});

it('shows the public owner and opens the setlist without a Play shortcut', async () => {
  render(<AuthProvider><PublicSetlistsView navigate={navigate} /></AuthProvider>);
  expect(await screen.findByText(/@demo/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /setlist.play/ })).toBeNull();
  fireEvent.click(screen.getByText('Sunday'));
  expect(navigate).toHaveBeenCalledWith('setlist-edit', { id: '1' });
});

it('offers editing only on owned Browse cards', async () => {
  api.mockResolvedValue({ ...data, songs: [{ id: 7, title: 'Grace', username: 'demo' }, { id: 8, title: 'Peace', username: 'other' }] });
  render(<AuthProvider><BrowseView navigate={navigate} /></AuthProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'songView.edit Grace' }));
  expect(navigate).toHaveBeenCalledWith('song-edit', { id: '7' });
  expect(screen.queryByRole('button', { name: 'songView.edit Peace' })).toBeNull();
  fireEvent.click(screen.getByText('Peace'));
  expect(navigate).toHaveBeenLastCalledWith('song-view', { id: '8' });
});
