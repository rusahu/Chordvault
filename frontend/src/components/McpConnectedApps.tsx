import { useI18n } from '../context/I18nContext';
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
  const { t, tReplace } = useI18n();
  if (!enabled && !connections.length) return null;
  return <>
    <Divider />
    <Title order={4} size="sm">{t('mcp.oauth')}</Title>
    {enabled && <Text size="sm">{t('mcp.oauthHelp')}</Text>}
    <Text size="sm" fw={500}>{t('mcp.connectedApps')}</Text>
    {!connections.length && <Text size="sm" c="dimmed">{t('mcp.noApps')}</Text>}
    {connections.map(app => <Group key={app.id} justify="space-between">
      <div style={{ overflowWrap: 'anywhere' }}>
        <Text fw={600}>{app.name}</Text>
        <Text size="xs" c="dimmed">{app.origins.join(', ')}</Text>
        <Text size="xs">{app.scopes.filter(scope => scope !== 'offline_access').join(', ')}</Text>
        <Text size="xs">{app.expires_at ? tReplace('mcp.expires', { date: new Date(app.expires_at).toLocaleString() }) : t('mcp.untilDisconnected')}</Text>
        <Text size="xs" c="dimmed">{tReplace('mcp.connected', { date: new Date(app.created_at).toLocaleDateString() })} · {tReplace('mcp.lastUsed', { date: app.last_used_at ? new Date(app.last_used_at).toLocaleString() : t('mcp.neverUsed') })}</Text></div>
      <Button variant="default" aria-label={tReplace('mcp.disconnectApp', { name: app.name })} disabled={disabled} onClick={() => confirmAction(tReplace('mcp.confirmDisconnect', { name: app.name }), () => onDisconnect(app.id),
        { labels: { confirm: t('mcp.disconnect'), cancel: t('common.cancel') } })}>{t('mcp.disconnect')}</Button>
    </Group>)}
  </>;
}
