import { useI18n } from '../context/I18nContext';
import { Button, Code, Group, Stack, Text, TextInput } from '@mantine/core';
import { useClipboard } from '@mantine/hooks';

export function CopyValue({ label, value, block }: { label: string; value: string; block?: boolean }) {
  const { t, tReplace } = useI18n();
  const { copy, copied, error } = useClipboard();
  const action = <Button variant="default" aria-label={tReplace('common.copyLabel', { label })} onClick={() => copy(value)}>
    {copied ? t('common.copied') : block ? t('common.copyToClipboard') : t('common.copy')}
  </Button>;

  return <Stack gap={4}>
    {block ? <>
      <Code block style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'all' }}>{value}</Code>
      {action}
    </> : <Group align="end" gap="xs">
      <TextInput flex={1} miw={100} readOnly label={label} value={value} onFocus={event => event.currentTarget.select()} />
      {action}
    </Group>}
    {error && <Text role="alert" size="sm" c="red">{t('common.copyManually')}</Text>}
  </Stack>;
}
