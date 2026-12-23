import { act, render, renderHook, screen, fireEvent, waitFor } from '@testing-library/react';
import { SettingsView } from '../SettingsView';
import { useSettingLoad } from '../../hooks/useSettingLoad';
import { ApiError, exportSongsBlob } from '../../lib/api';
import { MIN_PASSWORD_LENGTH } from '../../lib/constants';
const { call, auth, offline } = vi.hoisted(() => ({
  call: vi.fn(), auth: { user: null as { id: number; sessionId: string } | null, isAdmin: false },
  offline: { readOnly: false },
}));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => offline }));
vi.mock('../../hooks/useApi', () => ({ useApi: () => call }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../lib/api', async (original) => ({ ...await original<typeof import('../../lib/api')>(), exportSongsBlob: vi.fn() }));
afterEach(() => { auth.user = null; offline.readOnly = false; });
vi.mock('../../context/I18nContext', () => import('../../test/i18nMock'));
vi.mock('../../context/DemoContext', () => ({ useDemo: () => ({ demoMode: false }) }));
vi.mock('../../components/GeminiKeySettings', () => ({ GeminiKeySettings: () => null }));
const settings = {
  '/api/settings/mcp-tokens': { enabled: false, tokens: [] },
  '/api/settings/mcp-connections': { connections: [] },
  '/api/settings/languages': { languages: [] as string[] },
  '/api/settings/ocr-model': { model: 'flash', models: [{ id: 'flash', label: 'Flash' }, { id: 'pro', label: 'Pro' }] },
  '/api/settings/ocr-prompt': { prompt: 'Custom', defaultPrompt: 'Default' },
};
type SettingPath = keyof typeof settings;
const writes = () => call.mock.calls.filter(([method]) => method !== 'GET');
beforeEach(() => {
  vi.clearAllMocks();
  call.mockImplementation(async (_method: string, path: SettingPath) => settings[path]);
});
const fill = (confirmation: string, password = 'newpass') => {
  fireEvent.change(screen.getByLabelText('Current Password'), { target: { value: 'oldpass' } });
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirm New Password'), { target: { value: confirmation } });
};
it('describes the password minimum before typing and alongside the validation error', async () => {
  render(<SettingsView />);
  const input = screen.getByLabelText('New Password');
  const hint = `At least ${MIN_PASSWORD_LENGTH} characters`;
  expect(input).toHaveAccessibleDescription(hint);
  const short = 'x'.repeat(MIN_PASSWORD_LENGTH - 1);
  fill(short, short);
  fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
  const error = `New password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  expect(await screen.findByText(error)).toBeVisible();
  expect(input).toHaveAccessibleDescription(expect.stringContaining(hint));
  expect(writes()).toEqual([]);
});

it('accepts a password exactly at the minimum length', async () => {
  render(<SettingsView />);
  const password = 'x'.repeat(MIN_PASSWORD_LENGTH);
  fill(password, password);
  fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Password changed successfully');
  expect(writes()).toEqual([['PUT', '/api/auth/password', { current_password: 'oldpass', new_password: password }]]);
});

it('rejects mismatched passwords without making a write', async () => {
  render(<SettingsView />); fill('different');
  fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
  expect(await screen.findByText('New passwords do not match')).toBeInTheDocument();
  expect(call.mock.calls.filter(c => c[0] === 'PUT')).toHaveLength(0);
});
it('blocks repeated pending requests and reports a backend error', async () => {
  let reject: (reason: Error) => void = () => {};
  call.mockImplementation((method: string, path: SettingPath) => method === 'PUT'
    ? new Promise((_resolve, fail) => { reject = fail; }) : Promise.resolve(settings[path]));
  render(<SettingsView />); fill('newpass');
  const button = screen.getByRole('button', { name: 'Change Password' });
  fireEvent.click(button); fireEvent.click(button);
  expect(call.mock.calls.filter(c => c[0] === 'PUT')).toHaveLength(1); expect(button).toBeDisabled();
  reject(new Error('Current password incorrect'));
  await screen.findByText('Current password incorrect');
  await waitFor(() => expect(button).toBeEnabled());
});

it('resets passwords and announces a successful save', async () => {
  render(<SettingsView />);
  fill('newpass');
  fireEvent.click(screen.getByRole('button', { name: 'Change Password' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Password changed successfully');
  expect(call).toHaveBeenCalledWith('PUT', '/api/auth/password', {
    current_password: 'oldpass', new_password: 'newpass',
  });
  expect(screen.getByLabelText('Current Password')).toHaveValue('');
  expect(screen.getByLabelText('New Password')).toHaveValue('');
  expect(screen.getByLabelText('Confirm New Password')).toHaveValue('');
});
it('exposes standalone language removal to keyboard and screen-reader users', async () => {
  call.mockImplementation(async (_method: string, path: SettingPath) =>
    path.endsWith('/languages') ? { languages: ['en', 'zh'] } : settings[path]);
  render(<SettingsView />);
  const remove = await screen.findByRole('button', { name: 'Remove Chinese' });
  expect(remove.tabIndex).toBe(0);
  fireEvent.click(remove);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove Chinese' })).not.toBeInTheDocument());
  expect(call).toHaveBeenCalledWith('PUT', '/api/settings/languages', { languages: ['en'] });
});

it('reports a failed export and frees the button', async () => {
  auth.user = { id: 1, sessionId: 't' };
  vi.mocked(exportSongsBlob).mockRejectedValueOnce(new Error('Export failed (500)'));
  render(<SettingsView />);
  fireEvent.click(screen.getByRole('button', { name: 'Export Songs' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Export failed (500)');
  expect(screen.getByRole('button', { name: 'Export Songs' })).toBeEnabled();
});

it('saves an added language and says so', async () => {
  render(<SettingsView />);
  fireEvent.click(await screen.findByPlaceholderText('Search languages'));
  fireEvent.click(await screen.findByRole('option', { name: 'Chinese (zh)' }));
  await waitFor(() => expect(call).toHaveBeenCalledWith('PUT', '/api/settings/languages', { languages: ['zh'] }));
  expect(await screen.findByRole('status')).toHaveTextContent('Saved');
});

it('only shows an empty language list after a successful read', async () => {
  render(<SettingsView />);
  expect(screen.queryByText('No languages set')).toBeNull();
  expect(await screen.findByText('No languages set')).toBeInTheDocument();
});

it('keeps the API key link underlined at rest', async () => {
  render(<SettingsView />);
  await screen.findByText('No languages set');
  expect(screen.getByRole('link', { name: 'aistudio.google.com/apikey' })).toHaveAttribute('data-underline', 'always');
});

it('retries a failed language read before allowing additions and preserves saved languages', async () => {
  let attempts = 0;
  call.mockImplementation(async (_method: string, path: SettingPath) => {
    if (path !== '/api/settings/languages') return settings[path];
    if (!attempts++) throw new ApiError('Unavailable', 503);
    return { languages: ['en'] };
  });
  render(<SettingsView />);
  expect(await screen.findByLabelText('Prompt')).toHaveValue('Custom');
  expect(screen.queryByText('No languages set')).toBeNull();
  expect(screen.queryByPlaceholderText('Search languages')).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load your languages');
  expect(writes()).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  fireEvent.click(await screen.findByPlaceholderText('Search languages'));
  fireEvent.click(await screen.findByRole('option', { name: 'French (fr)' }));
  expect(await screen.findByRole('button', { name: 'Remove French' })).toBeEnabled();
  expect(writes()).toEqual([['PUT', '/api/settings/languages', { languages: ['en', 'fr'] }]]);
  expect(call.mock.calls.filter(([, path]) => path.endsWith('/ocr-prompt'))).toHaveLength(1);
});

it.each([
  ['/api/settings/ocr-model', 'Model', 'Prompt'],
  ['/api/settings/ocr-prompt', 'Prompt', 'Model'],
] as const)('isolates a failed %s read and restores controls on retry', async (failed, missing, available) => {
  let fail = true;
  call.mockImplementation(async (_method: string, path: SettingPath) => {
    if (path === failed && fail) throw new ApiError('Unavailable', 503);
    return settings[path];
  });
  render(<SettingsView />);
  await screen.findByText('No languages set');
  expect(screen.queryByLabelText(missing)).toBeNull();
  expect(screen.getByLabelText(available)).toBeEnabled();
  if (missing === 'Prompt') {
    for (const name of ['Save Prompt', 'Copy Default', 'Reset to Default']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
  }
  expect(writes()).toEqual([]);
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByLabelText(missing)).toHaveValue(missing === 'Prompt' ? 'Custom' : 'flash');
});

it('locks pending language changes and keeps the confirmed list after a failed save', async () => {
  let reject!: (error: Error) => void;
  call.mockImplementation(async (method: string, path: SettingPath) => {
    if (method === 'PUT') return new Promise((_resolve, fail) => { reject = fail; });
    return path.endsWith('/languages') ? { languages: ['en', 'fr'] } : settings[path];
  });
  render(<SettingsView />);
  fireEvent.click(await screen.findByRole('button', { name: 'Remove English' }));
  const remove = screen.getByRole('button', { name: 'Remove French' });
  expect(remove).toBeDisabled();
  expect(screen.getByPlaceholderText('Search languages')).toBeDisabled();
  fireEvent.click(remove);
  expect(writes()).toHaveLength(1);
  reject(new Error('Languages not saved'));
  await screen.findByText('Languages not saved');
  expect(screen.getByRole('button', { name: 'Remove English' })).toBeEnabled();
  expect(remove).toBeEnabled();
});

it('keeps the confirmed model and prompt after failed writes and allows recovery', async () => {
  render(<SettingsView />);
  await screen.findByText('No languages set');
  const model = screen.getByLabelText('Model');
  const prompt = screen.getByLabelText('Prompt');
  call.mockRejectedValueOnce(new Error('Model not saved'));
  fireEvent.change(model, { target: { value: 'pro' } });
  await screen.findByText('Model not saved');
  expect(model).toHaveValue('flash');
  fireEvent.change(model, { target: { value: 'pro' } });
  await screen.findByText('Default model saved');
  expect(model).toHaveValue('pro');

  fireEvent.change(prompt, { target: { value: 'Draft' } });
  call.mockRejectedValueOnce(new Error('Prompt not saved'));
  fireEvent.click(screen.getByRole('button', { name: 'Save Prompt' }));
  await screen.findByText('Prompt not saved');
  expect(prompt).toHaveValue('Draft');
  const reset = screen.getByRole('button', { name: 'Reset to Default' });
  call.mockRejectedValueOnce(new Error('Reset failed'));
  fireEvent.click(reset);
  await screen.findByText('Reset failed');
  expect(prompt).toHaveValue('Draft');
  fireEvent.click(reset);
  await screen.findByText('Reset to default prompt');
  expect(prompt).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Copy Default' }));
  expect(prompt).toHaveValue('Default');
  fireEvent.click(screen.getByRole('button', { name: 'Save Prompt' }));
  await screen.findByText('Custom prompt saved');
  expect(call).toHaveBeenCalledWith('PUT', '/api/settings/ocr-prompt', { prompt: 'Default' });
});

it.each([1, 2])('clears drafts and ignores late reads and writes on a new session for user %i', async id => {
  let finishRead!: (value: { languages: string[] }) => void;
  let finishWrite!: () => void;
  auth.user = { id: 1, sessionId: 'a' };
  call.mockImplementation(async (method: string, path: SettingPath) => {
    if (auth.user?.sessionId === 'a') {
      if (path.endsWith('/languages')) return new Promise(resolve => { finishRead = resolve; });
      if (method === 'PUT') return new Promise<void>(resolve => { finishWrite = resolve; });
    }
    return settings[path];
  });
  const { rerender } = render(<SettingsView />);
  fireEvent.change(await screen.findByLabelText('Prompt'), { target: { value: 'Private draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Prompt' }));
  auth.user = { id, sessionId: 'b' };
  rerender(<SettingsView />);
  expect(screen.queryByDisplayValue('Private draft')).toBeNull();
  await screen.findByText('No languages set');
  await act(async () => { finishRead({ languages: ['en'] }); finishWrite(); });
  expect(screen.queryByText('English')).toBeNull();
  expect(screen.queryByText('Custom prompt saved')).toBeNull();
  expect(screen.getByLabelText('Prompt')).toHaveValue('Custom');
});

it('prevents preference writes while read-only', async () => {
  offline.readOnly = true;
  render(<SettingsView />);
  await screen.findByText('No languages set');
  expect(screen.getByPlaceholderText('Search languages')).toBeDisabled();
  for (const label of ['Model', 'Prompt']) expect(screen.getByLabelText(label)).toBeDisabled();
  for (const name of ['Save Prompt', 'Reset to Default']) {
    expect(screen.getByRole('button', { name })).toBeDisabled();
  }
  expect(writes()).toEqual([]);
});

it('ignores an earlier request that resolves after a retry', async () => {
  let finish!: (value: string[]) => void;
  const load = vi.fn<() => Promise<string[]>>()
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(['fr']);
  const { result } = renderHook(() => useSettingLoad(load));
  await act(async () => result.current.retry());
  await act(async () => finish(['en']));
  expect(result.current.data).toEqual(['fr']);
});

it('does not report success to a draft owner that unmounted during a save', async () => {
  let finish!: () => void;
  const load = vi.fn().mockResolvedValue('Custom');
  const { result, unmount } = renderHook(() => useSettingLoad(load));
  await waitFor(() => expect(result.current.state).toBe('ready'));
  let saved!: Promise<boolean>;
  act(() => {
    saved = result.current.save('Draft', () => new Promise<void>(resolve => { finish = resolve; }), 'Saved');
  });
  unmount();
  finish();
  expect(await saved).toBe(false);
});

it('keeps model and prompt saves independent and blocks a reset until the prompt is saved', async () => {
  let finish!: () => void;
  render(<SettingsView />);
  await screen.findByText('No languages set');
  const prompt = screen.getByLabelText('Prompt');
  const model = screen.getByLabelText('Model');
  const reset = screen.getByRole('button', { name: 'Reset to Default' });
  fireEvent.change(prompt, { target: { value: 'New prompt' } });
  call.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Prompt' }));
  expect(prompt).toBeDisabled();
  expect(reset).toBeDisabled();
  fireEvent.click(reset);
  expect(model).toBeEnabled();
  fireEvent.change(model, { target: { value: 'pro' } });
  expect(model).toBeDisabled();
  await screen.findByText('Default model saved');
  expect(writes()).toEqual([
    ['PUT', '/api/settings/ocr-prompt', { prompt: 'New prompt' }],
    ['PUT', '/api/settings/ocr-model', { model: 'pro' }],
  ]);
  finish();
  await screen.findByText('Custom prompt saved');
  expect(reset).toBeEnabled();
  expect(prompt).toHaveValue('New prompt');
});
