import { screen, render, fireEvent, waitFor } from '@testing-library/react';
import { McpTokenSettings } from '../McpTokenSettings';
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../../hooks/useApi', () => ({ useApi: () => api }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'user' } }) }));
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
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm revoke' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('DELETE', '/api/settings/mcp-tokens/key1'));
});
