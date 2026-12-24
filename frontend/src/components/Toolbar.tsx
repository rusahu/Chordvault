import { useI18n } from '../context/I18nContext';
import { ActionIcon, Divider, Group } from '@mantine/core';
import { IconDownload, IconRestore } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { SetlistDefaultsButton } from './SetlistDefaultsButton';
import { ColumnsToggle, FitButton, KeyGroup, TextSizeGroup } from './ToolbarControls';

export interface ToolbarProps {
  currentKey: string;
  nashville: boolean;
  nashvilleDisabled?: boolean;
  onNashvilleChange: (checked: boolean) => void;
  twoCol: boolean;
  canUseTwoCol: boolean;
  onTwoColToggle: () => void;
  onFontChange: (delta: number) => void;
  onReset: () => void;
  onPickKey: (key: string) => void;
  onAutoFit?: () => void;
  onSaveOnline?: () => void;
  onSaveLocal?: () => void;
  onExportPdf?: () => void;
  isModified?: boolean;
  overrides?: { num?: boolean; twoCol?: boolean; font?: boolean };
  settingsPanel?: ReactNode;
  renderKey?: number | string;
  canReset: boolean;
}

export function Toolbar({ dense, ...props }: ToolbarProps & { dense?: boolean }) {
  const { t } = useI18n();
  const { twoCol, onReset, onAutoFit, onExportPdf, settingsPanel, canReset, overrides = {} } = props;
  return (
    <Group className="action-bar transpose-bar" role="group" aria-label={t('display.title')} gap="xs">
      <KeyGroup {...props} dense={dense} numOverridden={overrides.num} />
      <TextSizeGroup dense={dense} onFontChange={props.onFontChange} overridden={overrides.font} />
      {onAutoFit && <FitButton dense={dense} onAutoFit={onAutoFit} />}
      <ColumnsToggle twoCol={twoCol} canUseTwoCol={props.canUseTwoCol} onTwoColToggle={props.onTwoColToggle} overridden={overrides.twoCol} />
      <Divider orientation="vertical" mx={4} />
      {onExportPdf && (
        <ActionIcon variant="subtle" size="input-md" aria-label={t('display.exportPdf')} title={t('display.exportAsPdf')} onClick={onExportPdf}>
          <IconDownload size={20} aria-hidden />
        </ActionIcon>
      )}
      {settingsPanel && <SetlistDefaultsButton panel={settingsPanel} />}
      <ActionIcon variant="subtle" size="input-md" aria-label={t('display.resetFont')} title={t('display.resetFont')} onClick={onReset} disabled={!canReset}>
        <IconRestore size={20} aria-hidden />
      </ActionIcon>
    </Group>
  );
}
