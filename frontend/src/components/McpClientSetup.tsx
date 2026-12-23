import type { ReactNode } from 'react';
import { useDisclosure } from '@mantine/hooks';
import { Accordion, Anchor, Code, Group, Modal, Stack, Text } from '@mantine/core';
import { CopyValue } from './CopyValue';

function ClientGuide({ name, oauthOnly, children }: { name: string; oauthOnly?: boolean; children: ReactNode }) {
  return <Accordion.Item value={name.replace(/ /g, '-')}>
    <Accordion.Control>
      <Group component="span" justify="space-between" gap="xs" pr="xs">
        <Text component="span" size="sm" fw={600}>{name}</Text>
        <Text component="span" size="xs" c="dimmed">{oauthOnly ? 'OAuth' : 'OAuth or token'}</Text>
      </Group>
    </Accordion.Control>
    <Accordion.Panel><Stack gap="xs" fz="sm">
      <Text fw={600} size="sm">OAuth setup</Text>
      {children}
    </Stack></Accordion.Panel>
  </Accordion.Item>;
}

export function McpClientSetup({ endpoint }: { endpoint: string }) {
  const [opened, { open, close }] = useDisclosure();
  const codex = `[mcp_servers.chordvault]
url = ${JSON.stringify(endpoint)}`;
  const claude = (headers?: Record<string, string>) => JSON.stringify({
    mcpServers: { chordvault: { type: 'http', url: endpoint, headers } },
  }, null, 2);
  const tokenStep = <>
    <Text fw={600} size="sm" mt="xs">Personal token setup</Text>
    <div>Create a token in Integrations. Use a secret manager to set <Code>CHORDVAULT_TOKEN</Code> in the client’s environment.</div>
  </>;

  return <>
    <Text size="sm" c="dimmed">Choose how your assistant connects.{' '}
      <Anchor component="button" type="button" size="sm" underline="always" onClick={open} aria-haspopup="dialog">Setup guides</Anchor>
    </Text>
    <CopyValue label="MCP endpoint" value={endpoint} />
    <Modal opened={opened} onClose={close} title="Setup guides" size="lg" closeButtonProps={{ 'aria-label': 'Close setup guides' }}>
      <Stack gap="md">
        <CopyValue label="MCP endpoint" value={endpoint} />
        <Accordion variant="contained" radius="md">
          <ClientGuide name="Codex">
            <div>Add this server to <Code>~/.codex/config.toml</Code>, then run <Code>codex mcp login chordvault</Code> and approve access.</div>
            <CopyValue block label="Codex OAuth configuration" value={codex} />
            {tokenStep}
            <div>Add this to <Code>~/.codex/config.toml</Code>, then restart Codex.</div>
            <CopyValue block label="Codex configuration" value={codex + '\nbearer_token_env_var = "CHORDVAULT_TOKEN"'} />
          </ClientGuide>
          <ClientGuide name="Claude Code">
            <div>Add the server to <Code>.mcp.json</Code> in a trusted project. Open <Code>/mcp</Code> in Claude Code, select ChordVault and authenticate.</div>
            <CopyValue block label="Claude Code OAuth configuration" value={claude()} />
            {tokenStep}
            <div>Merge this into <Code>.mcp.json</Code> in a trusted project. Restart Claude Code and approve ChordVault when prompted.</div>
            <CopyValue block label="Claude Code configuration" value={claude({ Authorization: 'Bearer ${CHORDVAULT_TOKEN}' })} />
          </ClientGuide>
          <ClientGuide name="Claude.ai" oauthOnly>
            <div>In Connectors, add a custom connector with the public HTTPS endpoint above. Choose OAuth and Automatic registration (DCR), then connect and approve access in ChordVault.</div>
          </ClientGuide>
          <ClientGuide name="Other MCP clients">
            <div>Choose Streamable HTTP, paste the endpoint and select OAuth with dynamic client registration. Review the permissions in ChordVault.</div>
            <Text fw={600} size="sm" mt="xs">Personal token setup</Text>
            <div>Create a token in Integrations and enter it in the client’s bearer token field.</div>
            <div>If the client uses custom headers, replace <Code>{'<YOUR_TOKEN>'}</Code> with your token in its secure settings.</div>
            <CopyValue block label="authorization header" value="Authorization: Bearer <YOUR_TOKEN>" />
          </ClientGuide>
        </Accordion>
      </Stack>
    </Modal>
  </>;
}
