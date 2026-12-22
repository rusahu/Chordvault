import { ActionIcon, Button, Group, Stack, Switch, Text } from '@mantine/core';
import { IconRestore } from '@tabler/icons-react';
import { useI18n } from '../context/I18nContext';
import { TWO_COL_MIN_WIDTH } from '../lib/displayPreferences';

const switchStyles = { body: { justifyContent: 'space-between' } };

interface SettingsPanelProps {
  nashville: boolean;
  onNashvilleChange: (val: boolean) => void;
  hideYt: boolean;
  onHideYtChange: (val: boolean) => void;
  twoCol: boolean;
  canUseTwoCol: boolean;
  onTwoColChange: (val: boolean) => void;
  fontSize: number;
  onFontChange: (delta: number) => void;
  onFontReset: () => void;
  keepScreenOn?: boolean;
  onKeepScreenOnChange?: (val: boolean) => void;
}

export function SettingsPanel({
  nashville,
  onNashvilleChange,
  hideYt,
  onHideYtChange,
  twoCol,
  canUseTwoCol,
  onTwoColChange,
  fontSize,
  onFontChange,
  onFontReset,
  keepScreenOn,
  onKeepScreenOnChange,
}: SettingsPanelProps) {
  const { t, tReplace } = useI18n();
  const columnsLabel = t('display.columns');
  return (
    <>
      <Text size="sm" fw={600} c="dimmed" mb="md">Setlist defaults for all songs</Text>
      <Stack gap="md">
        {keepScreenOn !== undefined && onKeepScreenOnChange && (
          <Switch labelPosition="left" label="Keep screen on" checked={keepScreenOn} onChange={(e) => onKeepScreenOnChange(e.target.checked)} styles={switchStyles} />
        )}
        <Switch labelPosition="left" label="Number notation" checked={nashville} onChange={(e) => onNashvilleChange(e.target.checked)} styles={switchStyles} />
        <Switch labelPosition="left" label="Hide YouTube" checked={hideYt} onChange={(e) => onHideYtChange(e.target.checked)} styles={switchStyles} />
        <Switch labelPosition="left" label={columnsLabel} aria-label={columnsLabel} checked={twoCol} disabled={!canUseTwoCol}
          description={canUseTwoCol ? undefined : tReplace('display.columnsWidth', { width: TWO_COL_MIN_WIDTH })}
          onChange={(e) => onTwoColChange(e.target.checked)} styles={switchStyles} />
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm">Font size</Text>
          <Group className="action-bar" gap={6} wrap="nowrap">
            <Button.Group>
              <Button size="md" px="sm" aria-label="Decrease default font size" onClick={() => onFontChange(-1)}>A&#8722;</Button>
              <Button size="md" px="sm" aria-label="Increase default font size" onClick={() => onFontChange(1)}>A+</Button>
            </Button.Group>
            <ActionIcon size="input-md" aria-label="Reset default font size" title="Reset" disabled={fontSize === 0} onClick={onFontReset}>
              <IconRestore size={18} aria-hidden />
            </ActionIcon>
          </Group>
        </Group>
      </Stack>
    </>
  );
}
