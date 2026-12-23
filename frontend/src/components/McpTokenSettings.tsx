import { useState } from 'react';
import { Button, Group, Stack, Text, TextInput, NumberInput, Modal, Divider, Title } from '@mantine/core';
import { useSettingLoad } from '../hooks/useSettingLoad';
import { useBusyAction } from '../hooks/useBusyAction';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useOffline } from '../context/OfflineContext';
import { confirmAction } from '../lib/errors';
import { getMcpSettings, createMcpToken, revokeMcpToken, disconnectApp, registerClient } from '../lib/settingsApi';
import { SettingsSection } from './SettingsSection';
import { McpPermissions } from './McpPermissions';
import { validateScopes, type Scope } from '../../../shared/mcpScopes.mjs';
import { CopyValue } from './CopyValue';
import { McpClientSetup } from './McpClientSetup';

function ClaudeOAuth({ clientId, register, disabled }: { clientId?: string; register?: () => void; disabled: boolean }) {
  if (clientId) return <>
    <Text size="sm">Add a custom connector in Claude.ai using the MCP endpoint and this client ID. You’ll approve access in ChordVault.</Text>
    <CopyValue label="Claude OAuth client ID" value={clientId} />
  </>;
  if (!register) return <Text size="sm">Ask the ChordVault owner to set up Claude OAuth. Your client ID will appear here.</Text>;
  return <>
    <Text size="sm">Set up Claude.ai once for this server. Each person signs in and chooses what Claude can access.</Text>
    <Button variant="default" disabled={disabled} onClick={register}>Set up Claude OAuth</Button>
  </>;
}

export function McpTokenSettings() {
  const { user } = useAuth();
  const { readOnly } = useOffline();
  const call = useApi();
  const settings = useSettingLoad(getMcpSettings);
  const action = useBusyAction();
  const [scopes, setScopes] = useState<Scope[]>(['songs:read', 'setlists:read']);
  const [name, setName] = useState('');
  const [days, setDays] = useState<number | string>(90);
  const [secret, setSecret] = useState('');
  const canCreate = name.trim() && validateScopes(scopes) && typeof days === 'number' && Number.isInteger(days) && days >= 1 && days <= 365;

  function perform(task: () => Promise<unknown>) {
    if (readOnly || !action.active.current) return;
    void action.run(async () => {
      await task();
      if (action.active.current) settings.retry();
    });
  }
  const create = () => perform(async () => {
    const result = await createMcpToken(call, { name: name.trim(), scopes, expires_in_days: Number(days) });
    if (!action.active.current) return;
    setSecret(result.secret);
    setName('');
    setScopes(['songs:read', 'setlists:read']);
    setDays(90);
  });
  const data = settings.data;
  if (!data && settings.state === 'loading') return null;
  if (!data && settings.state === 'error') return <SettingsSection title="Integrations">
    <Text size="sm">Could not load MCP settings.</Text><Button variant="default" onClick={settings.retry}>Retry</Button>
  </SettingsSection>;
  if (!data || (!data.enabled && !data.tokens.length && !data.connections.length)) return null;
  const disabled = action.busy || readOnly;
  return <SettingsSection title="Integrations">
    <Stack gap="sm">
      {data.enabled ? <McpClientSetup endpoint={data.endpoint} />
        : <Text size="sm">MCP is disabled. You can still revoke access.</Text>}
      {(data.enabled || data.connections.length > 0) && <>
        <Divider />
        <Title order={4} size="sm">OAuth</Title>
        {data.enabled && <ClaudeOAuth clientId={data.client_id} disabled={disabled}
          register={user?.role === 'owner' ? () => perform(() => registerClient(call)) : undefined} />}
      </>}
      {data.connections.map(app => <Group key={app.id} justify="space-between">
        <div><Text fw={600}>{app.name}</Text><Text size="xs">{app.scopes.join(', ')}</Text>
          <Text size="xs" c="dimmed">Connected {new Date(app.created_at).toLocaleDateString()} · Last used {app.last_used_at ? new Date(app.last_used_at).toLocaleString() : 'never'}</Text></div>
        <Button variant="default" disabled={disabled} onClick={() => confirmAction('Disconnect ' + app.name + '?', () => perform(() => disconnectApp(call, app.id)),
          { labels: { confirm: 'Disconnect', cancel: 'Cancel' } })}>Disconnect</Button>
      </Group>)}
      {(data.enabled || data.tokens.length > 0) && <>
        <Divider />
        <Title order={4} size="sm">Personal access tokens</Title>
        {data.enabled && <Text size="sm">For Codex, Claude Code and other clients that use a token. Create a separate token for each app.</Text>}
      </>}
      {data.tokens.map(token => <Group key={token.id} justify="space-between">
        <div><Text fw={600}>{token.name}</Text><Text size="xs">{token.scopes.join(', ')}</Text>
          <Text size="xs" c="dimmed">Expires {new Date(token.expires_at).toLocaleDateString()} · Last used {token.last_used_at ? new Date(token.last_used_at).toLocaleString() : 'never'}</Text></div>
        <Button color="red" variant="subtle" disabled={disabled} onClick={() => confirmAction('Revoke access for ' + token.name + '?', () => perform(() => revokeMcpToken(call, token.id)),
          { labels: { confirm: 'Confirm revoke', cancel: 'Cancel' } })}>Revoke</Button>
      </Group>)}
      {data.enabled && <>
        <Group align="start" grow>
          <TextInput label="Token name" value={name} maxLength={80} onChange={event => setName(event.currentTarget.value)} />
          <NumberInput label="Expires in days" value={days} min={1} max={365} allowDecimal={false} onChange={setDays} />
        </Group>
        <McpPermissions scopes={scopes} setScopes={setScopes} />
        <Button disabled={disabled || !canCreate} onClick={create}>Create token</Button>
      </>}
      <Modal opened={!!secret} onClose={() => setSecret('')} title="Save your token">
        <Stack><Text size="sm">Copy this secret now. You won’t be able to see it again.</Text>
          <CopyValue label="Personal access token" value={secret} /><Button onClick={() => setSecret('')}>Done</Button></Stack>
      </Modal>
    </Stack>
  </SettingsSection>;
}
