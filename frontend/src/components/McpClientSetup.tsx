import type { ReactNode } from 'react';
import { useDisclosure } from '@mantine/hooks';
import { Accordion, Anchor, Button, Code, Group, Modal, Stack, Text } from '@mantine/core';
import { CopyValue } from './CopyValue';

function ClientGuide({ name, oauth, children }: { name: string; oauth?: boolean; children: ReactNode }) {
  return <Accordion.Item value={name}>
    <Accordion.Control>
      <Group component="span" justify="space-between" gap="xs" pr="xs">
        <Text component="span" size="sm" fw={600}>{name}</Text>
        <Text component="span" size="xs" c="dimmed">{oauth ? 'OAuth' : 'Personal token'}</Text>
      </Group>
    </Accordion.Control>
    <Accordion.Panel><Stack gap="xs" fz="sm">{children}</Stack></Accordion.Panel>
  </Accordion.Item>;
}

interface ClaudeSetupProps {
  clientId?: string;
  register?: () => void;
  disabled: boolean;
}

function ClaudeSetup({ clientId, register, disabled }: ClaudeSetupProps) {
  if (clientId) return <>
    <CopyValue label="Claude OAuth client ID" value={clientId} />
    <div>In Claude.ai, open Connectors and add a custom connector using the MCP endpoint above.</div>
    <div>Choose OAuth, then <strong>Your own OAuth client</strong>. Paste the client ID and leave the client secret blank. Connect and review the permissions in ChordVault.</div>
  </>;
  if (!register) return <div>Ask the ChordVault owner to set up Claude OAuth. Then come back here for the client ID.</div>;
  return <>
    <div>Set up Claude.ai once for this server. Each person then connects with the same client ID and approves their own access.</div>
    <Button variant="default" disabled={disabled} onClick={register}>Set up Claude OAuth</Button>
  </>;
}

export function McpClientSetup({ endpoint, ...oauth }: ClaudeSetupProps & { endpoint: string }) {
  const [opened, { open, close }] = useDisclosure();
  const codex = `[mcp_servers.chordvault]
url = ${JSON.stringify(endpoint)}
bearer_token_env_var = "CHORDVAULT_TOKEN"`;
  const claude = JSON.stringify({
    mcpServers: { chordvault: { type: 'http', url: endpoint, headers: { Authorization: 'Bearer ${CHORDVAULT_TOKEN}' } } },
  }, null, 2);
  const tokenStep = <div>Create a personal token in Integrations. Use a secret manager to set <Code>CHORDVAULT_TOKEN</Code> in the environment where you start the client.</div>;

  return <>
    <Text size="sm" c="dimmed">Connect an AI assistant using MCP.{' '}
      <Anchor component="button" type="button" size="sm" underline="always" onClick={open} aria-haspopup="dialog">Setup guides</Anchor>
    </Text>
    <CopyValue label="MCP endpoint" value={endpoint} />
    <Modal opened={opened} onClose={close} title="Setup guides" size="lg" closeButtonProps={{ 'aria-label': 'Close setup guides' }}>
      <Stack gap="md">
        <CopyValue label="MCP endpoint" value={endpoint} />
        <Accordion variant="contained" radius="md">
          <ClientGuide name="Codex">
            {tokenStep}
            <div>Add this to <Code>~/.codex/config.toml</Code>, then restart Codex.</div>
            <CopyValue block label="Codex configuration" value={codex} />
          </ClientGuide>
          <ClientGuide name="Claude Code">
            {tokenStep}
            <div>Merge this into <Code>.mcp.json</Code> in a trusted project. Restart Claude Code and approve ChordVault when prompted.</div>
            <CopyValue block label="Claude Code configuration" value={claude} />
          </ClientGuide>
          <ClientGuide name="Claude.ai" oauth>
            <ClaudeSetup {...oauth} />
          </ClientGuide>
          <ClientGuide name="Other MCP clients">
            <div>Choose Streamable HTTP and paste the MCP endpoint above. Create a personal token in Integrations and enter it in the client’s bearer token field.</div>
            <div>If the client uses custom headers, replace <Code>{'<YOUR_TOKEN>'}</Code> with your token in its secure settings.</div>
            <CopyValue block label="authorization header" value="Authorization: Bearer <YOUR_TOKEN>" />
          </ClientGuide>
        </Accordion>
      </Stack>
    </Modal>
  </>;
}
