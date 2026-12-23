import { screen, render, fireEvent, waitFor } from '@testing-library/react';
import { McpTokenSettings } from '../McpTokenSettings';
const { api, user } = vi.hoisted(() => ({ api: vi.fn(), user: { role: 'user' } }));
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user }) }));
vi.mock('../../context/OfflineContext', () => ({ useOffline: () => ({ readOnly: false }) }));

beforeEach(() => {
  user.role = 'user';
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

it('allows confirmed revocation while issuance is off', async () => {
  api.mockResolvedValueOnce({ enabled: false, tokens: [{ id: 'key1', name: 'Practice', expires_at: '2027-01-01', scopes: ['songs:read'] }] });
  render(<McpTokenSettings />);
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
  expect(screen.getByText(/Codex, Claude Code/)).toBeVisible();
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

it('offers OAuth registration directly to the owner without opening a guide', async () => {
  user.role = 'owner';
  render(<McpTokenSettings />);
  const setup = await screen.findByRole('button', { name: 'Set up Claude OAuth' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Create token' })).toBeVisible();
  fireEvent.click(setup);
  await waitFor(() => expect(api).toHaveBeenCalledWith('POST', '/api/settings/mcp-connections', {}));
});

it('tells members how to request OAuth setup without offering the owner action', async () => {
  render(<McpTokenSettings />);
  expect(await screen.findByText(/ask the ChordVault owner/i)).toBeVisible();
  expect(screen.queryByText('Set up Claude OAuth')).toBeNull();
});

it('shows the client ID on the main page and keeps detailed steps in the guide', async () => {
  api.mockResolvedValueOnce({ enabled: true, endpoint: 'https://example.org/mcp', tokens: [] })
    .mockResolvedValueOnce({ connections: [], client_id: 'public-id' });
  render(<McpTokenSettings />);
  expect(await screen.findByLabelText('Claude OAuth client ID')).toHaveValue('public-id');
  expect(screen.queryByRole('dialog')).toBeNull();
  await openGuides();
  fireEvent.click(screen.getByText('Claude.ai'));
  await waitFor(() => expect(screen.getByText(/leave the client secret blank/i)).toBeVisible());
});
