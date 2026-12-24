import { Button, Divider, Group, Text, Title } from '@mantine/core';
import { confirmAction } from '../lib/errors';
import type { McpConnection } from '../lib/settingsApi';

interface Props {
  enabled: boolean;
  disabled: boolean;
  connections: McpConnection[];
  onDisconnect: (id: string) => void;
}

export function McpConnectedApps({ enabled, disabled, connections, onDisconnect }: Props) {
  if (!enabled && !connections.length) return null;
  return <>
    <Divider />
    <Title order={4} size="sm">OAuth</Title>
    {enabled && <Text size="sm">Add the MCP endpoint in your assistant and choose OAuth. Sign in to ChordVault and approve the permissions you want to share.</Text>}
    <Text size="sm" fw={500}>Connected apps</Text>
    {!connections.length && <Text size="sm" c="dimmed">No apps connected yet.</Text>}
    {connections.map(app => <Group key={app.id} justify="space-between">
      <div style={{ overflowWrap: 'anywhere' }}>
        <Text fw={600}>{app.name}</Text>
        <Text size="xs" c="dimmed">{app.origins.join(', ')}</Text>
        <Text size="xs">{app.scopes.filter(scope => scope !== 'offline_access').join(', ')}</Text>
        <Text size="xs">{app.expires_at ? 'Expires ' + new Date(app.expires_at).toLocaleString() : 'Until disconnected'}</Text>
        <Text size="xs" c="dimmed">Connected {new Date(app.created_at).toLocaleDateString()} · Last used {app.last_used_at ? new Date(app.last_used_at).toLocaleString() : 'never'}</Text></div>
      <Button variant="default" aria-label={'Disconnect ' + app.name} disabled={disabled} onClick={() => confirmAction('Disconnect ' + app.name + '?', () => onDisconnect(app.id),
        { labels: { confirm: 'Disconnect', cancel: 'Cancel' } })}>Disconnect</Button>
    </Group>)}
  </>;
}
