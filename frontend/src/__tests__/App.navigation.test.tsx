import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../App';

const { call, user } = vi.hoisted(() => ({ call: vi.fn(), user: { id: 1, sessionId: 'initial-session' } }));
vi.mock('../hooks/useApi', () => ({ useApi: () => call }));
vi.mock('../lib/api', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/api')>(),
  api: vi.fn().mockResolvedValue({ demoMode: false }),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user, isAdmin: false }) }));
vi.mock('../components/Nav', () => ({ Nav: () => null }));
vi.mock('../context/I18nContext', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('../views/SetlistPlayView', async () => {
  const { useSetlistPlayer } = await import('../hooks/useSetlistPlayer');
  return {
    SetlistPlayView: (props: Parameters<typeof useSetlistPlayer>[0]) => {
      const { setlist, index } = useSetlistPlayer(props);
      return <output data-testid="player">{setlist?.id}:{index}:{setlist?.name}</output>;
    },
  };
});

afterEach(() => { history.replaceState(null, '', '/'); vi.restoreAllMocks(); });

it('lets App navigate to a different setlist while the old playback listener is mounted', async () => {
  call.mockImplementation((_method: string, path: string) => Promise.resolve({
    id: Number(path.split('/').pop()), name: 'Setlist', visibility: 'public', event_date: null,
    entries: [0, 1].map(i => ({ entry_id: i, song_id: i + 1, content: '[C]Grace', target_key: null })),
  }));
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  history.replaceState(null, '', '#setlist/1/play');
  render(<App />);
  await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('1:0'));
  await act(async () => { location.hash = '#setlist/2/play/1'; });
  await waitFor(() => expect(call).toHaveBeenCalledWith('GET', '/api/setlists/2'));
  await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('2:1'));
  expect(location.hash).toBe('#setlist/2/play/1');
});

it('drops the handoff when the session changes or playback is left', async () => {
  const entry = { entry_id: 11, song_id: 3, title: 'Music', artist: '', content: '[C]chart', target_key: null };
  const set = { id: 7, user_id: 1, name: 'Original set', visibility: 'private', event_date: null, entries: [entry] };
  let latest = set;
  call.mockImplementation((_method, path) => Promise.resolve(path === '/api/setlists/7' ? latest : []));
  history.replaceState(null, '', '#setlist/7');
  const { rerender } = render(<App />);
  fireEvent.click(await screen.findByText('Music'));
  await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('7:0:Original set'));
  expect(call.mock.calls.filter(([,path]) => path === '/api/setlists/7')).toHaveLength(1);

  latest = { ...set, name: 'New session set' };
  const previous = user.sessionId;
  try {
    user.sessionId = 'replacement-session';
    rerender(<App />);
    await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('7:0:New session set'));

    await act(async () => { location.hash = '#about'; });
    await screen.findByText('Your chord sheet library');
    latest = { ...set, name: 'Next visit' };
    await act(async () => { location.hash = '#setlist/7/play?entry=11'; });
    await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('7:0:Next visit'));
  } finally { user.sessionId = previous; }
});
