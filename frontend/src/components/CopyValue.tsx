import { Button, Code, Group, Stack, Text, TextInput } from '@mantine/core';
import { useClipboard } from '@mantine/hooks';

export function CopyValue({ label, value, block }: { label: string; value: string; block?: boolean }) {
  const { copy, copied, error } = useClipboard();
  const action = <Button variant="default" aria-label={`Copy ${label}`} onClick={() => copy(value)}>
    {copied ? 'Copied' : block ? 'Copy to clipboard' : 'Copy'}
  </Button>;

  return <Stack gap={4}>
    {block ? <>
      <Code block style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'all' }}>{value}</Code>
      {action}
    </> : <Group align="end" gap="xs">
      <TextInput flex={1} miw={100} readOnly label={label} value={value} onFocus={event => event.currentTarget.select()} />
      {action}
    </Group>}
    {error && <Text role="alert" size="sm" c="red">Select the value and copy it manually.</Text>}
  </Stack>;
}
