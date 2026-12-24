import { screen, render, fireEvent, waitFor, within } from '@testing-library/react';
import { McpTokenSettings } from '../McpTokenSettings';
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../context/I18nContext', () => import('../../test/i18nMock'));
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => ({ readOnly: false }) }));

beforeEach(() => {
  api.mockReset().mockImplementation(async (method, path) => {
    if (method === 'POST') return { secret: 'once-only' };
    if (path.endsWith('connections')) return { connections: [] };
    return { enabled: true, endpoint: 'https://example.org/mcp', tokens: [] };
  });
});

it('starts with both reads, links publish to write and reveals the secret only until dismissed', async () => {
  render(<McpTokenSettings />);
  const name = await screen.findByLabelText('Token name');
  expect(screen.getByRole('table', { name: 'Permissions' })).toBeVisible();
  expect(screen.getByRole('columnheader', { name: 'Publish' })).toBeVisible();
  expect(screen.getByRole('rowheader', { name: 'Setlists' })).toBeVisible();
  expect(screen.getByLabelText('Read songs')).toBeChecked();
  expect(screen.getByLabelText('Read setlists')).toBeChecked();
  fireEvent.click(screen.getByLabelText('Publish songs'));
  expect(screen.getByLabelText('Write songs')).toBeChecked();
  fireEvent.click(screen.getByLabelText('Read songs'));
  expect(screen.getByLabelText('Publish songs')).not.toBeChecked();
  fireEvent.change(name, { target: { value: 'Practice' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create token' }));
  expect(await screen.findByDisplayValue('once-only')).toBeVisible();
  expect(api).toHaveBeenCalledWith('POST', '/api/settings/mcp-tokens', { name: 'Practice', scopes: ['setlists:read'], expires_in_days: 90 });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(screen.queryByDisplayValue('once-only')).toBeNull());
});

it.each([
  ['months', { expires_in_months: 2 }],
  ['years', { expires_in_years: 2 }],
  ['never', { never_expires: true }],
] as const)('creates tokens with %s and resets to 90 days', async (unit, expected) => {
  render(<McpTokenSettings />);
  fireEvent.change(await screen.findByLabelText('Token name'), { target: { value: 'Studio' } });
  fireEvent.change(screen.getByLabelText('Expiration unit'), { target: { value: unit } });
  if (unit === 'never') {
    expect(screen.queryByLabelText('Duration')).toBeNull();
    expect(screen.getByText(/until you revoke it/)).toBeVisible();
  } else {
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Create token' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '2' } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Create token' }));
  await screen.findByDisplayValue('once-only');
  expect(api).toHaveBeenCalledWith('POST', '/api/settings/mcp-tokens', {
    name: 'Studio', scopes: ['songs:read', 'setlists:read'], ...expected,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByLabelText('Expiration unit')).toHaveValue('days');
  expect(screen.getByLabelText('Duration')).toHaveValue('90');
});

it('allows confirmed revocation while issuance is off', async () => {
  api.mockResolvedValueOnce({ enabled: false, tokens: [{ id: 'key1', name: 'Practice', expires_at: null, scopes: ['songs:read'] }] });
  render(<McpTokenSettings />);
  expect(await screen.findByText(/Never expires/)).toBeVisible();
  fireEvent.click(await screen.findByRole('button', { name: 'Revoke' }));
  expect(screen.queryByLabelText('Token name')).toBeNull();
  expect(screen.queryByText('Setup guides')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'OAuth' })).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm revoke' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('DELETE', '/api/settings/mcp-tokens/key1'));
});

async function openGuides() {
  fireEvent.click(await screen.findByRole('button', { name: 'Setup guides' }));
  await screen.findByRole('dialog', { name: 'Setup guides' });
}

it('shows both access methods and preserves the token form when guides close', async () => {
  render(<McpTokenSettings />);
  const name = await screen.findByLabelText('Token name');
  fireEvent.change(name, { target: { value: 'Practice' } });
  fireEvent.click(screen.getByLabelText('Write songs'));
  expect(screen.getByRole('heading', { name: 'OAuth' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Personal access tokens' })).toBeVisible();
  expect(screen.queryByText(/Codex|Claude/)).toBeNull();
  expect(screen.getByText(/No apps connected/i)).toBeVisible();
  expect(screen.queryByRole('button', { name: /Codex|Claude Code|Other MCP clients/ })).toBeNull();
  await openGuides();
  expect(screen.getByText('Codex')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Close setup guides' }));
  await waitFor(() => expect(screen.queryByText('Codex')).toBeNull());
  expect(name).toHaveValue('Practice');
  expect(screen.getByLabelText('Write songs')).toBeChecked();
});

it('offers all four clients and copies instance-specific configuration without credentials', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    render(<McpTokenSettings />);
    expect(await screen.findByLabelText('MCP endpoint')).toHaveValue('https://example.org/mcp');
    await openGuides();
    for (const client of ['Codex', 'Claude Code', 'Claude.ai', 'Other MCP clients']) {
      expect(screen.getByRole('button', { name: new RegExp(client) })).toBeVisible();
    }
    fireEvent.click(screen.getByText('Codex'));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy Codex configuration' }));
    expect(writeText).toHaveBeenLastCalledWith('[mcp_servers.chordvault]\nurl = "https://example.org/mcp"\nbearer_token_env_var = "CHORDVAULT_TOKEN"');
    fireEvent.click(screen.getByText('Claude Code'));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy Claude Code configuration' }));
    expect(JSON.parse(writeText.mock.lastCall![0])).toEqual({
      mcpServers: { chordvault: { type: 'http', url: 'https://example.org/mcp', headers: { Authorization: 'Bearer ${CHORDVAULT_TOKEN}' } } },
    });
    fireEvent.click(screen.getByText('Other MCP clients'));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy authorization header' }));
    expect(writeText).toHaveBeenLastCalledWith('Authorization: Bearer <YOUR_TOKEN>');
    expect(api.mock.calls.every(([method]) => method === 'GET')).toBe(true);
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('shows each approved app and disconnects only the selected grant', async () => {
  const connections = ['Rehearsal', 'Songbook'].map(name => ({
    expires_at: name === 'Rehearsal' ? null : '2027-01-10T00:00:00Z',
    id: name.toLowerCase(), name, origins: ['https://' + name.toLowerCase() + '.example.org'], scopes: ['songs:read'], created_at: '2026-12-23', last_used_at: null,
  }));
  api.mockResolvedValueOnce({ enabled: true, endpoint: 'https://example.org/mcp', tokens: [] })
    .mockResolvedValueOnce({ connections });
  render(<McpTokenSettings />);
  expect(await screen.findByText('Rehearsal')).toBeVisible();
  expect(screen.getByText('Songbook')).toBeVisible();
  expect(screen.getByText('Until disconnected')).toBeVisible();
  expect(screen.getByText('Expires ' + new Date('2027-01-10T00:00:00Z').toLocaleString())).toBeVisible();
  expect(screen.getByText('https://songbook.example.org')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Disconnect Songbook' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('DELETE', '/api/settings/mcp-connections/songbook'));
});

it('offers OAuth and token setup without registering an app from Settings', async () => {
  render(<McpTokenSettings />);
  await openGuides();
  for (const name of ['Codex', 'Claude Code', 'Claude.ai', 'Other MCP clients']) {
    fireEvent.click(screen.getByText(name));
    const panel = await screen.findByRole('region', { name: new RegExp(name) });
    await waitFor(() => expect(within(panel).getByText('OAuth setup')).toBeVisible());
  }
  expect(screen.queryByText('Set up Claude OAuth')).toBeNull();
  expect(api.mock.calls.every(([method]) => method === 'GET')).toBe(true);
});

it.each(['token', 'app'])('keeps a revoked %s removed when refreshing fails and allows retry', async kind => {
  const item = { id: 'key1', name: 'Practice', scopes: ['songs:read'], origins: [], created_at: '2026-12-23' };
  api.mockResolvedValueOnce({ enabled: true, tokens: kind === 'token' ? [item] : [] })
    .mockResolvedValueOnce({ connections: kind === 'app' ? [item] : [] })
    .mockResolvedValueOnce({ success: true })
    .mockRejectedValueOnce(new Error('Offline'));
  render(<McpTokenSettings />);
  fireEvent.click(await screen.findByRole('button', { name: kind === 'token' ? 'Revoke' : 'Disconnect Practice' }));
  fireEvent.click(await screen.findByRole('button', { name: kind === 'token' ? 'Confirm revoke' : 'Disconnect' }));
  const retry = await screen.findByRole('button', { name: 'Retry' });
  expect(screen.queryByText('Practice')).toBeNull();
  fireEvent.click(retry);
  await waitFor(() => expect(screen.queryByText('Retry')).toBeNull());
  expect(api.mock.calls.filter(([method]) => method === 'DELETE')).toHaveLength(1);
});

it('keeps the token if revocation fails', async () => {
  api.mockResolvedValueOnce({ enabled: true, tokens: [{ id: 'key1', name: 'Practice', scopes: [] }] })
    .mockResolvedValueOnce({ connections: [] }).mockRejectedValueOnce(new Error('Denied'));
  render(<McpTokenSettings />);
  fireEvent.click(await screen.findByRole('button', { name: 'Revoke' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm revoke' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('DELETE', '/api/settings/mcp-tokens/key1'));
  expect(screen.getByText('Practice')).toBeVisible();
});

it('keeps a newly issued secret available when the next read fails', async () => {
  render(<McpTokenSettings />);
  fireEvent.change(await screen.findByLabelText('Token name'), { target: { value: 'Practice' } });
  api.mockResolvedValueOnce({ secret: 'once-only' }).mockRejectedValueOnce(new Error('Offline'));
  fireEvent.click(screen.getByRole('button', { name: 'Create token' }));
  await screen.findByText('Could not load MCP settings.');
  expect(screen.getByDisplayValue('once-only')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(await screen.findByRole('button', { name: 'Retry' })).toBeVisible();
});
