import { Button, Stack, Text } from '@mantine/core';
import { useSettingLoad } from '../hooks/useSettingLoad';
import { useBusyAction } from '../hooks/useBusyAction';
import { useApi } from '../hooks/useApi';
import { useOffline } from '../context/OfflineContext';
import { getMcpSettings, createMcpToken, revokeMcpToken, disconnectApp } from '../lib/settingsApi';
import { SettingsSection } from './SettingsSection';
import { McpClientSetup } from './McpClientSetup';
import { McpConnectedApps } from './McpConnectedApps';
import { McpPersonalAccessTokens } from './McpPersonalAccessTokens';

export function McpTokenSettings() {
  const { readOnly } = useOffline();
  const call = useApi();
  const settings = useSettingLoad(getMcpSettings);
  const action = useBusyAction();

  function perform(task: () => Promise<unknown>, next = settings.data) {
    if (readOnly || !action.active.current) return;
    void action.run(async () => {
      await task();
      if (action.active.current && next) settings.refresh(next);
    });
  }

  const data = settings.data;
  if (!data && settings.state === 'loading') return null;
  const error = settings.state === 'error' && <>
    <Text size="sm">Could not load MCP settings.</Text><Button variant="default" onClick={settings.retry}>Retry</Button>
  </>;
  if (!data) return <SettingsSection title="Integrations">{error}</SettingsSection>;
  if (!error && !data.enabled && !data.tokens.length && !data.connections.length) return null;
  const disabled = action.busy || readOnly;
  return <SettingsSection title="Integrations">
    <Stack gap="sm">
      {error}
      {data.enabled ? <McpClientSetup endpoint={data.endpoint} />
        : <Text size="sm">MCP is disabled. You can still revoke access.</Text>}
      <McpConnectedApps enabled={data.enabled} disabled={disabled} connections={data.connections}
        onDisconnect={id => perform(() => disconnectApp(call, id), {
          ...data, connections: data.connections.filter(app => app.id !== id),
        })} />
      <McpPersonalAccessTokens enabled={data.enabled} disabled={disabled} tokens={data.tokens}
        onRevoke={id => perform(() => revokeMcpToken(call, id), {
          ...data, tokens: data.tokens.filter(token => token.id !== id),
        })}
        onCreate={(input, reveal) => perform(async () => {
          const { secret } = await createMcpToken(call, input);
          if (action.active.current) reveal(secret);
        })} />
    </Stack>
  </SettingsSection>;
}
