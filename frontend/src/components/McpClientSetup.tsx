import { useI18n } from '../context/I18nContext';
import type { ReactNode } from 'react';
import { useDisclosure } from '@mantine/hooks';
import { Accordion, Anchor, Code, Group, Modal, Stack, Text } from '@mantine/core';
import { CopyValue } from './CopyValue';

function guideStep(text: string, values: Record<string, string>) {
  return <div>{text.split(/\{(\w+)\}/).map((part, i) =>
    i % 2 ? <Code key={part}>{values[part]}</Code> : part)}</div>;
}

function ClientGuide({ name, oauthOnly, children }: { name: string; oauthOnly?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  return <Accordion.Item value={name.replace(/ /g, '-')}>
    <Accordion.Control>
      <Group component="span" justify="space-between" gap="xs" pr="xs">
        <Text component="span" size="sm" fw={600}>{name}</Text>
        <Text component="span" size="xs" c="dimmed">{oauthOnly ? t('mcp.oauth') : t('mcp.oauthOrToken')}</Text>
      </Group>
    </Accordion.Control>
    <Accordion.Panel><Stack gap="xs" fz="sm">
      <Text fw={600} size="sm">{t('mcp.oauthSetup')}</Text>
      {children}
    </Stack></Accordion.Panel>
  </Accordion.Item>;
}

export function McpClientSetup({ endpoint }: { endpoint: string }) {
  const { t } = useI18n();
  const [opened, { open, close }] = useDisclosure();
  const codex = `[mcp_servers.chordvault]
url = ${JSON.stringify(endpoint)}`;
  const claude = (headers?: Record<string, string>) => JSON.stringify({
    mcpServers: { chordvault: { type: 'http', url: endpoint, headers } },
  }, null, 2);
  const tokenStep = <>
    <Text fw={600} size="sm" mt="xs">{t('mcp.tokenSetup')}</Text>
    {guideStep(t('mcp.secretSetup'), { variable: 'CHORDVAULT_TOKEN' })}
  </>;

  return <>
    <Text size="sm" c="dimmed">{t('mcp.chooseConnection')}{' '}
      <Anchor component="button" type="button" size="sm" underline="always" onClick={open} aria-haspopup="dialog">{t('mcp.guides')}</Anchor>
    </Text>
    <CopyValue label={t('mcp.endpoint')} value={endpoint} />
    <Modal opened={opened} onClose={close} title={t('mcp.guides')} size="lg" closeButtonProps={{ 'aria-label': t('mcp.closeGuides') }}>
      <Stack gap="md">
        <CopyValue label={t('mcp.endpoint')} value={endpoint} />
        <Accordion variant="contained" radius="md">
          <ClientGuide name="Codex">
            {guideStep(t('mcp.codexStep'), { file: '~/.codex/config.toml', command: 'codex mcp login chordvault' })}
            <CopyValue block label={t('mcp.codexOauth')} value={codex} />
            {tokenStep}
            {guideStep(t('mcp.codexRestart'), { file: '~/.codex/config.toml' })}
            <CopyValue block label={t('mcp.codexConfig')} value={codex + '\nbearer_token_env_var = "CHORDVAULT_TOKEN"'} />
          </ClientGuide>
          <ClientGuide name="Claude Code">
            {guideStep(t('mcp.claudeStep'), { file: '.mcp.json', command: '/mcp' })}
            <CopyValue block label={t('mcp.claudeOauth')} value={claude()} />
            {tokenStep}
            {guideStep(t('mcp.claudeRestart'), { file: '.mcp.json' })}
            <CopyValue block label={t('mcp.claudeConfig')} value={claude({ Authorization: 'Bearer ${CHORDVAULT_TOKEN}' })} />
          </ClientGuide>
          <ClientGuide name="Claude.ai" oauthOnly>
            <div>{t('mcp.webGuide')}</div>
          </ClientGuide>
          <ClientGuide name={t('mcp.otherClients')}>
            <div>{t('mcp.otherGuide')}</div>
            <Text fw={600} size="sm" mt="xs">{t('mcp.tokenSetup')}</Text>
            <div>{t('mcp.tokenGuide')}</div>
            {guideStep(t('mcp.customHeaders'), { token: '<YOUR_TOKEN>' })}
            <CopyValue block label={t('mcp.header')} value="Authorization: Bearer <YOUR_TOKEN>" />
          </ClientGuide>
        </Accordion>
      </Stack>
    </Modal>
  </>;
}
