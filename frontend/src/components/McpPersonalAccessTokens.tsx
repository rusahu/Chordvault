import { useI18n } from '../context/I18nContext';
import { useState } from 'react';
import { Button, Group, Stack, Text, TextInput, NumberInput, NativeSelect, SimpleGrid, Input, Modal, Divider, Title } from '@mantine/core';
import { confirmAction } from '../lib/errors';
import type { McpAccess, TokenInput, TokenLifetime } from '../lib/settingsApi';
import { McpPermissions } from './McpPermissions';
import { validateScopes, type Scope } from '../../../shared/mcpScopes.mjs';
import { CopyValue } from './CopyValue';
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

interface Props {
  enabled: boolean;
  disabled: boolean;
  tokens: McpAccess[];
  onRevoke: (id: string) => void;
  onCreate: (input: TokenInput, reveal: (secret: string) => void) => void;
}

export function McpPersonalAccessTokens({ enabled, disabled, tokens, onRevoke, onCreate }: Props) {
  const { t, tReplace } = useI18n();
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

  function create() {
    if (!lifetime) return;
    onCreate({ name: name.trim(), scopes, ...lifetime }, value => {
      setSecret(value);
      setName('');
      setScopes(['songs:read', 'setlists:read']);
      changeUnit('days');
    });
  }

  return <>
    {(enabled || tokens.length > 0) && <>
      <Divider />
      <Title order={4} size="sm">{t('mcp.tokens')}</Title>
      {enabled && <Text size="sm">{t('mcp.tokenHelp')}</Text>}
    </>}
    {tokens.map(token => <Group key={token.id} justify="space-between">
      <div><Text fw={600}>{token.name}</Text><Text size="xs">{token.scopes.join(', ')}</Text>
        <Text size="xs" c="dimmed">{token.expires_at ? tReplace('mcp.expires', { date: new Date(token.expires_at).toLocaleDateString() }) : t('mcp.neverExpires')} · {tReplace('mcp.lastUsed', { date: token.last_used_at ? new Date(token.last_used_at).toLocaleString() : t('mcp.neverUsed') })}</Text></div>
      <Button color="red" variant="subtle" disabled={disabled} onClick={() => confirmAction(tReplace('mcp.revokeToken', { name: token.name }), () => onRevoke(token.id),
        { labels: { confirm: t('mcp.confirmRevoke'), cancel: t('common.cancel') } })}>{t('mcp.revoke')}</Button>
    </Group>)}
    {enabled && <>
      <SimpleGrid minColWidth="min(100%, 15rem)" autoFlow="auto-fit" spacing="sm">
        <TextInput label={t('mcp.tokenName')} value={name} maxLength={80} onChange={event => setName(event.currentTarget.value)} />
        <Input.Wrapper label={t('mcp.expiration')} description={unit === 'never' ? t('mcp.noExpiryHint') : undefined}
          inputWrapperOrder={['label', 'input', 'description']}>
          <Group wrap="nowrap" gap="xs" grow>
            {unit !== 'never' && <NumberInput aria-label={t('mcp.duration')} min={1} max={limits.TOKEN_LIFETIME[unit]}
              value={amount} allowDecimal={false} allowNegative={false} onChange={setAmount} />}
            <NativeSelect aria-label={t('mcp.unit')} value={unit} onChange={event => changeUnit(event.currentTarget.value as Unit)}>
              <option value="days">{t('mcp.days')}</option>
              <option value="months">{t('mcp.months')}</option>
              <option value="years">{t('mcp.years')}</option>
              <option value="never">{t('mcp.never')}</option>
            </NativeSelect>
          </Group>
        </Input.Wrapper>
      </SimpleGrid>
      <McpPermissions scopes={scopes} setScopes={setScopes} />
      <Button disabled={disabled || !canCreate} onClick={create}>{t('mcp.createToken')}</Button>
    </>}
    <Modal opened={!!secret} onClose={() => setSecret('')} title={t('mcp.saveToken')}>
      <Stack><Text size="sm">{t('mcp.secretHelp')}</Text>
        <CopyValue label={t('mcp.personalToken')} value={secret} /><Button onClick={() => setSecret('')}>{t('common.done')}</Button></Stack>
    </Modal>
  </>;
}
