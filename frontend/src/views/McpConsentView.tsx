import { useEffect, useState } from 'react';
import { Button, Center, Checkbox, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { McpPermissions } from '../components/McpPermissions';
import { useBusyAction } from '../hooks/useBusyAction';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { allScopes, validateScopes, type Scope } from '../../../shared/mcpScopes.mjs';
import type { User } from '../types';

interface Preview {
  account: string;
  name: string;
  redirectOrigin: string;
  requested: string[];
  sessionId: string;
}

export function McpConsentView() {
  const [preview, setPreview] = useState<Preview>();
  const [scopes, setScopes] = useState<Scope[]>([]);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const { busy, run } = useBusyAction({ lockOnSuccess: true });
  const oauth_query = location.search.slice(1);

  useEffect(() => {
    let active = true;
    async function load() {
      const { sessionId } = await api<User>('GET', '/api/auth/session');
      const data = await api<Preview>('POST', '/api/auth/oauth2/preview', { oauth_query }, sessionId);
      if (!active) return;
      setPreview({ ...data, sessionId });
      setScopes(allScopes.filter(scope => scope.endsWith(':read') && data.requested.includes(scope)));
    }
    void load().catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [oauth_query]);

  function respond(accept: boolean) {
    if (!preview) return;
    void run(async () => {
      const scope = [...scopes, ...(offline ? ['offline_access'] : [])].join(' ');
      const response = await api<{ url: string }>('POST', '/api/auth/oauth2/consent', {
        oauth_query, accept, ...(accept ? { scope, keep_until_disconnected: offline } : {}),
      }, preview.sessionId);
      location.replace(response.url);
    }, e => setError(errorMessage(e)));
  }

  return <Center mih="100dvh" p="md">
    <Paper withBorder radius="lg" p="xl" maw={560} w="100%">
      <Stack>
        <Text c="dimmed" fw={600}>ChordVault</Text>
        {preview ? <>
          <Title order={2} style={{ overflowWrap: 'anywhere' }}>Connect {preview.name}?</Title>
          <Text size="sm">The app supplied this name. Only continue if you started this connection and recognize where you’ll return.</Text>
          <Text ff="monospace" size="sm" style={{ overflowWrap: 'anywhere' }}>{preview.redirectOrigin}</Text>
          <Text>Choose what {preview.name} can do in the library of <strong>{preview.account}</strong>.</Text>
          <McpPermissions scopes={scopes} setScopes={setScopes} available={preview.requested} />
          {preview.requested.includes('offline_access') && <Checkbox label="Stay connected until I disconnect"
            description="Leave unchecked for one hour of access. You can disconnect this app anytime in Settings → Integrations."
            checked={offline} onChange={event => setOffline(event.currentTarget.checked)} />}
          <Group justify="end">
            <Button variant="default" disabled={busy} onClick={() => respond(false)}>Cancel</Button>
            <Button disabled={busy || !validateScopes(scopes)} onClick={() => respond(true)}>Allow</Button>
          </Group>
        </> : !error && <Text>Checking connection…</Text>}
        {error && <Text role="alert" c="red">{error} Restart the connection in your assistant.</Text>}
      </Stack>
    </Paper>
  </Center>;
}
