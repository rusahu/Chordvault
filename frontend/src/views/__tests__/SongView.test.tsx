import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { modals } from '@mantine/modals';
import { SongView } from '../SongView';
import { TestWrapper } from '../../test/wrappers';
import { ApiError } from '../../lib/api';
import { exportSongPdf } from '../../lib/pdf-export';
import type { Song } from '../../types';

const { reads, offline, apiCall, auth } = vi.hoisted(() => ({
  apiCall: vi.fn(),
  auth: { user: null as { username: string } | null, isAdmin: false },
  reads: { getSong: vi.fn(), getVersions: vi.fn(async () => []) },
  offline: { readOnly: false, state: { revision: '"r1"' } as { revision: string; removedSongs?: number[] } | undefined },
}));
vi.mock('../../hooks/useLibraryRead', () => ({ useLibraryRead: () => reads }));
vi.mock('../../lib/pdf-export', () => ({ exportSongPdf: vi.fn().mockResolvedValue([]) }));
vi.mock('../../lib/autoFit', () => ({ autoFit: () => ({ fontSize: -3, twoCol: false, needsScroll: true }) }));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => offline }));
vi.mock('../../hooks/useApi', () => ({ useApi: () => apiCall }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../context/I18nContext', () => import('../../test/i18nMock'));

const song = (title: string): Song => ({ id: 3, title, artist: '', content: `{title: ${title}}\n[G]Grace`, visibility: 'public', username: 'someone', language: 'en' } as Song);
const show = (navigate = vi.fn()) => render(<TestWrapper><SongView songId={3} navigate={navigate} /></TestWrapper>);
const newDownload = (view: ReturnType<typeof show>, revision: string) => {
  offline.state = { revision };
  view.rerender(<TestWrapper><SongView songId={3} navigate={vi.fn()} /></TestWrapper>);
};

beforeEach(() => { vi.clearAllMocks(); auth.user = null; auth.isAdmin = false; reads.getSong.mockReset(); offline.state = { revision: '"r1"' }; });

it('exports with the saved size after a temporary partial Fit', async () => {
  localStorage.setItem('cv_fontsize', '2');
  reads.getSong.mockResolvedValue(song('Long chart'));
  const { container } = show();
  fireEvent.click(await screen.findByRole('button', { name: 'Fit' }));
  expect(container.querySelector('.chord-sheet-wrap')).toHaveStyle({ '--font-scale': '0.64' });
  fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  await waitFor(() => expect(exportSongPdf).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ fontSize: 2 })));
});

it('updates the open song when the download changes without blanking it', async () => {
  let finish!: (value: Song) => void;
  reads.getSong.mockResolvedValueOnce(song('First Title')).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = show();
  expect(await screen.findAllByText('First Title')).not.toHaveLength(0);
  newDownload(view, '"r2"');
  expect(reads.getSong).toHaveBeenCalledTimes(2);
  expect(screen.queryByLabelText('common.loading')).toBeNull();
  expect(screen.getAllByText('First Title')).not.toHaveLength(0);
  await act(async () => finish(song('Second Title')));
  expect(screen.getAllByText('Second Title')).not.toHaveLength(0);
});

it('keeps the shown song when a refresh cannot reach the server', async () => {
  reads.getSong.mockResolvedValueOnce(song('First Title')).mockRejectedValueOnce(new Error('This item is not available in your downloaded library. Connect and refresh your download.'));
  const view = show();
  await screen.findAllByText('First Title');
  await act(async () => newDownload(view, '"r2"'));
  expect(screen.getAllByText('First Title')).not.toHaveLength(0);
});

it('withdraws an evicted song until a new detail response authorizes it', async () => {
  let finish!: (value: Song) => void;
  reads.getSong.mockResolvedValueOnce(song('Old chart')).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = show();
  await screen.findAllByText('Old chart');
  offline.state = { revision: 'B', removedSongs: [3] };
  view.rerender(<TestWrapper><SongView songId={3} navigate={vi.fn()} /></TestWrapper>);
  expect(screen.queryByText('Old chart')).toBeNull();
  expect(reads.getSong).toHaveBeenCalledTimes(2);
  await act(async () => finish(song('Authorized chart')));
  expect(screen.getAllByText('Authorized chart')).not.toHaveLength(0);
});

it('shows the error when a refreshed song is gone', async () => {
  reads.getSong.mockResolvedValueOnce(song('First Title')).mockRejectedValueOnce(new ApiError('Song not found', 404));
  const view = show();
  await screen.findAllByText('First Title');
  await act(async () => newDownload(view, '"r2"'));
  expect(await screen.findByText('Song not found')).toBeInTheDocument();
  expect(screen.queryByText('First Title')).toBeNull();
});


it('lets an admin explicitly select a legacy correction target', async () => {
  auth.user = { username: 'moderator' };
  auth.isAdmin = true;
  reads.getSong.mockResolvedValue(song('First Title'));
  const legacy = { id: 42, content: '[D]Fixed', username: 'singer', needs_target: true, targets: [
    { id: 3, title: 'Original', username: 'someone' }, { id: 4, title: 'Alternate', username: 'other' },
  ] };
  apiCall.mockResolvedValueOnce([legacy]).mockResolvedValue({ success: true, target_id: 4 });
  vi.spyOn(modals, 'openConfirmModal').mockImplementation(options => { options.onConfirm?.(); return 'confirm'; });
  const navigate = vi.fn();
  show(navigate);
  const approve = await screen.findByRole('button', { name: 'Approve' });
  expect(approve).toBeDisabled();
  fireEvent.change(screen.getByRole('combobox', { name: 'Arrangement to correct' }), { target: { value: '4' } });
  fireEvent.click(approve);
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('song-view', { id: '4' }));
  expect(apiCall).toHaveBeenCalledWith('PUT', '/api/corrections/42/approve', { target_id: 4 });
});

it('withdraws pending corrections when the viewer loses review access', async () => {
  auth.user = { username: 'someone' };
  reads.getSong.mockResolvedValue(song('First Title'));
  apiCall.mockResolvedValue([{ id: 7, username: 'singer', content: '[D]Fixed' }]);
  const view = show();
  expect(await screen.findByRole('button', { name: 'Reject' })).toBeEnabled();
  auth.user = { username: 'viewer' };
  newDownload(view, 'r2');
  expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
});
