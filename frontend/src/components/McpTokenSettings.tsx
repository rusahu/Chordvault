import { useState } from 'react';
import { Button, Group, Stack, Text, TextInput, NumberInput, NativeSelect, SimpleGrid, Input, Modal, Divider, Title } from '@mantine/core';
import { useSettingLoad } from '../hooks/useSettingLoad';
import { useBusyAction } from '../hooks/useBusyAction';
import { useApi } from '../hooks/useApi';
import { useOffline } from '../context/OfflineContext';
import { confirmAction } from '../lib/errors';
import { getMcpSettings, createMcpToken, revokeMcpToken, disconnectApp, type TokenLifetime } from '../lib/settingsApi';
import { SettingsSection } from './SettingsSection';
import { McpPermissions } from './McpPermissions';
import { validateScopes, type Scope } from '../../../shared/mcpScopes.mjs';
import { CopyValue } from './CopyValue';
import { McpClientSetup } from './McpClientSetup';
import { limits } from '../../../shared/public-constants.json';

type Unit = keyof typeof limits.TOKEN_LIFETIME | 'never';
const defaults = { days: 90, months: 3, years: 1, never: 0 };

function tokenLifetime(unit: Unit, amount: number | string): TokenLifetime | null {
  if (unit === 'never') return { never_expires: true };
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1 || amount > limits.TOKEN_LIFETIME[unit]) return null;
  if (unit === 'months') return { expires_in_months: amount };
  if (unit === 'years') return { expires_in_years: amount };
  return { expires_in_days: amount };
}

export function McpTokenSettings() {
  const { readOnly } = useOffline();
  const call = useApi();
  const settings = useSettingLoad(getMcpSettings);
  const action = useBusyAction();
  const [scopes, setScopes] = useState<Scope[]>(['songs:read', 'setlists:read']);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<Unit>('days');
  const [amount, setAmount] = useState<number | string>(defaults.days);
  const [secret, setSecret] = useState('');
  const lifetime = tokenLifetime(unit, amount);
  const canCreate = name.trim() && validateScopes(scopes) && lifetime;

  function changeUnit(next: Unit) {
    setUnit(next);
    setAmount(defaults[next]);
  }

  function perform(task: () => Promise<unknown>, next = settings.data) {
    if (readOnly || !action.active.current) return;
    void action.run(async () => {
      await task();
      if (action.active.current && next) settings.refresh(next);
    });
  }
  const create = () => perform(async () => {
    if (!lifetime) return;
    const result = await createMcpToken(call, { name: name.trim(), scopes, ...lifetime });
    if (!action.active.current) return;
    setSecret(result.secret);
    setName('');
    setScopes(['songs:read', 'setlists:read']);
    changeUnit('days');
  });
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
      {(data.enabled || data.connections.length > 0) && <>
        <Divider />
        <Title order={4} size="sm">OAuth</Title>
        {data.enabled && <Text size="sm">Add the MCP endpoint in your assistant and choose OAuth. Sign in to ChordVault and approve the permissions you want to share.</Text>}
        <Text size="sm" fw={500}>Connected apps</Text>
        {!data.connections.length && <Text size="sm" c="dimmed">No apps connected yet.</Text>}
      </>}
      {data.connections.map(app => <Group key={app.id} justify="space-between">
        <div style={{ overflowWrap: 'anywhere' }}>
          <Text fw={600}>{app.name}</Text>
          <Text size="xs" c="dimmed">{app.origins.join(', ')}</Text>
          <Text size="xs">{app.scopes.filter(scope => scope !== 'offline_access').join(', ')}</Text>
          <Text size="xs">{app.expires_at ? 'Expires ' + new Date(app.expires_at).toLocaleString() : 'Until disconnected'}</Text>
          <Text size="xs" c="dimmed">Connected {new Date(app.created_at).toLocaleDateString()} · Last used {app.last_used_at ? new Date(app.last_used_at).toLocaleString() : 'never'}</Text></div>
        <Button variant="default" aria-label={'Disconnect ' + app.name} disabled={disabled} onClick={() => confirmAction('Disconnect ' + app.name + '?', () => perform(() => disconnectApp(call, app.id), { ...data, connections: data.connections.filter(item => item.id !== app.id) }),
          { labels: { confirm: 'Disconnect', cancel: 'Cancel' } })}>Disconnect</Button>
      </Group>)}
      {(data.enabled || data.tokens.length > 0) && <>
        <Divider />
        <Title order={4} size="sm">Personal access tokens</Title>
        {data.enabled && <Text size="sm">For scripts or apps that need a secret key. Create one token per app and store it securely.</Text>}
      </>}
      {data.tokens.map(token => <Group key={token.id} justify="space-between">
        <div><Text fw={600}>{token.name}</Text><Text size="xs">{token.scopes.join(', ')}</Text>
          <Text size="xs" c="dimmed">{token.expires_at ? 'Expires ' + new Date(token.expires_at).toLocaleDateString() : 'Never expires'} · Last used {token.last_used_at ? new Date(token.last_used_at).toLocaleString() : 'never'}</Text></div>
        <Button color="red" variant="subtle" disabled={disabled} onClick={() => confirmAction('Revoke access for ' + token.name + '?', () => perform(() => revokeMcpToken(call, token.id), { ...data, tokens: data.tokens.filter(item => item.id !== token.id) }),
          { labels: { confirm: 'Confirm revoke', cancel: 'Cancel' } })}>Revoke</Button>
      </Group>)}
      {data.enabled && <>
        <SimpleGrid minColWidth="min(100%, 15rem)" autoFlow="auto-fit" spacing="sm">
          <TextInput label="Token name" value={name} maxLength={80} onChange={event => setName(event.currentTarget.value)} />
          <Input.Wrapper label="Expiration" description={unit === 'never' ? 'This token stays valid until you revoke it.' : undefined}
            inputWrapperOrder={['label', 'input', 'description']}>
            <Group wrap="nowrap" gap="xs" grow>
              {unit !== 'never' && <NumberInput aria-label="Duration" min={1} max={limits.TOKEN_LIFETIME[unit]}
                value={amount} allowDecimal={false} allowNegative={false} onChange={setAmount} />}
              <NativeSelect aria-label="Expiration unit" value={unit} onChange={event => changeUnit(event.currentTarget.value as Unit)}>
                <option value="days">Days</option>
                <option value="months">Months</option>
                <option value="years">Years</option>
                <option value="never">Never</option>
              </NativeSelect>
            </Group>
          </Input.Wrapper>
        </SimpleGrid>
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
