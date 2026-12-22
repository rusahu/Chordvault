import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CorrectionView } from '../CorrectionView';

const { api, toast } = vi.hoisted(() => ({ api: vi.fn(), toast: vi.fn() }));
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));
vi.mock('../../lib/notifications', () => ({ showStatusNotification: toast }));
vi.mock('../../context/I18nContext', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('../../components/CodeMirrorEditor', () => import('../../test/codeMirrorMock'));

beforeEach(() => vi.clearAllMocks());

it('reports a load failure and leaves', async () => {
  api.mockRejectedValue(new Error('Song not found'));
  const navigate = vi.fn();
  render(<CorrectionView songId={3} navigate={navigate} />);
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('browse', {}, { leave: true }));
  expect(toast).toHaveBeenCalledWith('Song not found', 'error');
});

it('reports a rejected submission with the server message', async () => {
  const content = '{title: T}\n{key: C}\n[C]a';
  api.mockImplementation((method: string) => method === 'GET' ? Promise.resolve({ content }) : Promise.reject(new Error('Too many corrections')));
  render(<CorrectionView songId={3} navigate={vi.fn()} />);
  await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue(content));
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith('Too many corrections', 'error'));
});

it('does not redirect or notify when a submitted correction completes after leaving', async () => {
  const content = '{title: T}\n{key: C}\n[C]a';
  let finish!: () => void;
  api.mockResolvedValueOnce({ content }).mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
  const navigate = vi.fn();
  const { unmount } = render(<CorrectionView songId={3} navigate={navigate} />);
  await waitFor(() => expect(screen.getByLabelText('editor')).toHaveValue(content));
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(api).toHaveBeenCalledWith('POST', '/api/songs/3/correction', expect.anything());
  unmount();
  await act(async () => finish());
  expect(navigate).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
});

it('ignores a failed load after leaving the correction editor', async () => {
  let fail!: (error: Error) => void;
  api.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  const navigate = vi.fn();
  const { unmount } = render(<CorrectionView songId={3} navigate={navigate} />);
  unmount();
  await act(async () => fail(new Error('Song unavailable')));
  expect(navigate).not.toHaveBeenCalled();
  expect(toast).not.toHaveBeenCalled();
});
