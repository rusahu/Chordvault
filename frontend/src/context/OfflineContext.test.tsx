import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OfflineProvider, useOffline, useOfflineActivity } from './OfflineContext';
import { offlineLibrary } from '../lib/offlineLibrary';
import { ApiError } from '../lib/api';
import { downloadOfflineLibrary } from '../lib/offlineDownload';

const { user, auth, logout } = vi.hoisted(() => {
  const user = { id: 7, username: 'fixture', role: 'user', sessionId: 'test' };
  return { user, auth: { user }, logout: vi.fn() };
});
vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: auth.user, logout }) }));
vi.mock('../lib/offlineDownload', () => ({ downloadOfflineLibrary: vi.fn(async () => true) }));
function View({ playing }: { playing: boolean }) {
  useOfflineActivity(playing);
  const offline = useOffline();
  return <><span>{offline.readOnly ? 'read only' : 'online'}</span><button onClick={() => void offline.refresh(true)}>Refresh</button>
    <button onClick={() => void offline.markLibraryChanged({ kind: 'songs' })}>Changed</button><span>{offline.state?.pending?.length ? 'save waiting' : 'saved'}</span></>;
}
beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.setItem('cv_user', JSON.stringify(user));
  await offlineLibrary.db.open();
  await offlineLibrary.enable(user.id);
  vi.mocked(downloadOfflineLibrary).mockImplementation(freshCheck);
});
afterEach(async () => { await offlineLibrary.db.delete(); localStorage.clear(); vi.restoreAllMocks(); auth.user = user; });
it('defers automatic downloads throughout playback, then checks after leaving', async () => {
  const view = render(<OfflineProvider><View playing /></OfflineProvider>);
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(downloadOfflineLibrary).not.toHaveBeenCalled();
  view.rerender(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
});
it('does not start a request from a tab whose stored account changed', async () => {
  localStorage.setItem('cv_user', JSON.stringify({ ...user, id: 8 }));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await act(async () => { screen.getByText('Refresh').click(); window.dispatchEvent(new Event('focus')); });
  expect(downloadOfflineLibrary).not.toHaveBeenCalled();
});
it('blocks duplicate pending refreshes', async () => {
  let finish!: (value: boolean) => void;
  vi.mocked(downloadOfflineLibrary).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
  await act(async () => { screen.getByText('Refresh').click(); screen.getByText('Refresh').click(); });
  expect(downloadOfflineLibrary).toHaveBeenCalledOnce();
  await act(async () => finish(true));
});

async function installDownload() {
  const ticket = await offlineLibrary.beginRefresh(user.id);
  await offlineLibrary.replaceDownload(ticket!, { schemaVersion: 1, accountId: user.id, songs: [], catalog: [], setlists: [] }, '"r1"');
}
async function freshCheck() { await offlineLibrary.db.state.update('current', { checkedAt: Date.now(), pending: [] }); return true; }

it('checks the download on start even when it was checked moments ago', async () => {
  await offlineLibrary.db.state.update('current', { checkedAt: Date.now() });
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
});
it('syncs after a change once the editor lets go', async () => {
  const view = render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
  view.rerender(<OfflineProvider><View playing /></OfflineProvider>);
  await act(async () => { screen.getByText('Changed').click(); });
  await screen.findByText('save waiting');
  view.rerender(<OfflineProvider><View playing /></OfflineProvider>);
  expect(downloadOfflineLibrary).toHaveBeenCalledOnce();
  expect(screen.getByText('save waiting')).toBeInTheDocument();
  view.rerender(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledTimes(2));
  view.rerender(<OfflineProvider><View playing={false} /></OfflineProvider>);
  expect(await screen.findByText('saved')).toBeInTheDocument();
});
it('syncs again when a change lands during a sync', async () => {
  let finishFirst!: (value: boolean) => void;
  let finishSecond!: (value: boolean) => void;
  vi.mocked(downloadOfflineLibrary)
    .mockImplementationOnce(async () => { await freshCheck(); return new Promise(resolve => { finishFirst = resolve; }); })
    .mockImplementationOnce(() => new Promise(resolve => { finishSecond = resolve; }));
  const view = render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
  await act(async () => { screen.getByText('Changed').click(); });
  await screen.findByText('save waiting');
  await act(async () => finishFirst(true));
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledTimes(2));
  view.rerender(<OfflineProvider><View playing={false} /></OfflineProvider>);
  expect(screen.getByText('save waiting')).toBeInTheDocument();
  await act(async () => { await freshCheck(); finishSecond(true); });
  view.rerender(<OfflineProvider><View playing={false} /></OfflineProvider>);
  expect(await screen.findByText('saved')).toBeInTheDocument();
});
it('shows viewing only when a sync cannot reach the server', async () => {
  await installDownload();
  vi.mocked(downloadOfflineLibrary).mockRejectedValue(new TypeError('Failed to fetch'));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  expect(await screen.findByText('read only')).toBeInTheDocument();
});
it('stays editable when a sync fails without any download', async () => {
  vi.mocked(downloadOfflineLibrary).mockRejectedValue(new TypeError('Failed to fetch'));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalled());
  expect(screen.getByText('online')).toBeInTheDocument();
});
it('forgets a waiting save and viewing only when the account changes', async () => {
  await installDownload();
  vi.mocked(downloadOfflineLibrary).mockRejectedValue(new TypeError('Failed to fetch'));
  const view = render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await screen.findByText('read only');
  await act(async () => { screen.getByText('Changed').click(); });
  await screen.findByText('save waiting');
  auth.user = { ...user, id: 8 };
  localStorage.setItem('cv_user', JSON.stringify(auth.user));
  view.rerender(<OfflineProvider><View playing={false} /></OfflineProvider>);
  expect(await screen.findByText('online')).toBeInTheDocument();
  expect(await screen.findByText('saved')).toBeInTheDocument();
});
it('keeps a waiting save when the same account gets a new token', async () => {
  const view = render(<OfflineProvider><View playing /></OfflineProvider>);
  await act(async () => { screen.getByText('Changed').click(); });
  await screen.findByText('save waiting');
  auth.user = { ...user, sessionId: 'renewed' };
  view.rerender(<OfflineProvider><View playing /></OfflineProvider>);
  await act(async () => {});
  expect(screen.getByText('save waiting')).toBeInTheDocument();
});
it('retries on the next focus after a failed manual refresh', async () => {
  vi.mocked(downloadOfflineLibrary).mockImplementationOnce(freshCheck).mockRejectedValueOnce(new TypeError('Failed to fetch'));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
  await act(async () => { screen.getByText('Refresh').click(); });
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledTimes(2));
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledTimes(3));
});
it('stays editable when the download is missing rows', async () => {
  await installDownload();
  await offlineLibrary.db.state.update('current', { songCount: 5 });
  vi.mocked(downloadOfflineLibrary).mockRejectedValue(new TypeError('Failed to fetch'));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalled());
  await act(async () => {});
  expect(screen.getByText('online')).toBeInTheDocument();
});


it.each([
  new ApiError('Account is disabled', 403, 'ACCOUNT_DISABLED'),
  new ApiError('Session expired', 401),
])('signs out the current session after a background rejection: %s', async error => {
  vi.mocked(downloadOfflineLibrary).mockRejectedValue(error);
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(logout).toHaveBeenCalledOnce());
});

it('keeps a renewed same-account session on an older download rejection', async () => {
  let reject!: (reason: unknown) => void;
  vi.mocked(downloadOfflineLibrary).mockImplementation(() => new Promise((_resolve, no) => { reject = no; }));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
  localStorage.setItem('cv_user', JSON.stringify({ ...user, sessionId: 'renewed' }));
  await act(async () => reject(new ApiError('Account is disabled', 403, 'ACCOUNT_DISABLED')));
  expect(logout).not.toHaveBeenCalled();
});

it('does not start a new download with a token another tab has replaced', async () => {
  await installDownload();
  localStorage.setItem('cv_user', JSON.stringify({ ...user, sessionId: 'renewed' }));
  render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await act(async () => { screen.getByText('Refresh').click(); window.dispatchEvent(new Event('focus')); });
  await waitFor(() => expect(screen.getByText('online')).toBeInTheDocument());
  expect(downloadOfflineLibrary).not.toHaveBeenCalled();
});

it('refreshes the current account only when the last playback hold ends', async () => {
  const held = (count: number) => <OfflineProvider><View playing={count > 0} /><View playing={count > 1} /></OfflineProvider>;
  const view = render(held(2));
  auth.user = { ...user, id: 8, sessionId: 'second' };
  localStorage.setItem('cv_user', JSON.stringify(auth.user));
  view.rerender(held(2));
  await waitFor(async () => expect((await offlineLibrary.state())?.enabled).toBe(false));
  await act(async () => { await offlineLibrary.enable(auth.user.id); });
  view.rerender(held(1));
  await act(async () => { window.dispatchEvent(new Event('online')); window.dispatchEvent(new Event('focus')); });
  expect(downloadOfflineLibrary).not.toHaveBeenCalled();
  view.rerender(held(0));
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
  expect(vi.mocked(downloadOfflineLibrary).mock.calls[0][0]).toEqual(auth.user);
});

it('uses the renewed token for a retry queued during the previous download', async () => {
  let finish!: (value: boolean) => void;
  vi.mocked(downloadOfflineLibrary).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = render(<OfflineProvider><View playing={false} /></OfflineProvider>);
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByText('Changed'));
  await screen.findByText('save waiting');

  // Pause the final status read and the new session's own refresh independently.
  const state = await offlineLibrary.state();
  let releaseRetry!: () => void;
  let releaseSession!: () => void;
  const status = vi.spyOn(offlineLibrary, 'status')
    .mockImplementationOnce(() => new Promise(resolve => { releaseRetry = () => resolve(state); }))
    .mockImplementationOnce(() => new Promise(resolve => { releaseSession = () => resolve(state); }));
  await act(async () => finish(true));
  expect(status).toHaveBeenCalledOnce();
  auth.user = { ...user, sessionId: 'renewed' };
  localStorage.setItem('cv_user', JSON.stringify(auth.user));
  view.rerender(<OfflineProvider><View playing={false} /></OfflineProvider>);
  expect(status).toHaveBeenCalledTimes(2);
  await act(async () => releaseRetry());
  await waitFor(() => expect(downloadOfflineLibrary).toHaveBeenCalledTimes(2));
  expect(vi.mocked(downloadOfflineLibrary).mock.calls[1][0].sessionId).toBe('renewed');
  await act(async () => releaseSession());
});
