import { ActionIcon, Button, Indicator, Popover, Text, VisuallyHidden, type MantineSize } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconArrowsMaximize, IconChevronDown, IconLayoutColumns } from '@tabler/icons-react';
import { useEffect, type ReactNode } from 'react';
import { useI18n } from '../context/I18nContext';
import { TWO_COL_MIN_WIDTH } from '../lib/displayPreferences';
import { KeyPicker, type KeyPickerProps } from './KeyPicker';

type ControlSize = Extract<MantineSize, 'md' | 'lg'>;

/** A small dot marking a setting changed for this song only. */
function OverrideDot({ on, children, ...rest }: { on?: boolean; children: ReactNode; role?: string; 'aria-label'?: string }) {
  return (
    <Indicator inline disabled={!on} size={7} offset={5} withBorder data-overridden={on || undefined} {...rest}>
      {children}
    </Indicator>
  );
}

/** Joined buttons, named for assistive tech, with the override dot. */
function ControlGroup({ label, overridden, children }: { label: string; overridden?: boolean; children: ReactNode }) {
  return (
    <OverrideDot on={overridden} role="group" aria-label={label}>
      <Button.Group>{children}</Button.Group>
    </OverrideDot>
  );
}

interface KeyGroupProps extends KeyPickerProps {
  renderKey?: number | string;
  nashville?: boolean;
  nashvilleDisabled?: boolean;
  onNashvilleChange?: (checked: boolean) => void;
  numOverridden?: boolean;
  size?: ControlSize;
  dense?: boolean;
  /** Show only the key letter; "Key" stays in the accessible name. */
  keyOnly?: boolean;
}

export function KeyGroup({ currentKey, onPickKey, isModified, onSaveOnline, onSaveLocal, renderKey, nashville, nashvilleDisabled, onNashvilleChange, numOverridden, size = 'md', dense, keyOnly }: KeyGroupProps) {
  const { t } = useI18n();
  const [opened, { toggle, close }] = useDisclosure(false);
  useEffect(close, [renderKey, close]);
  const closeAfter = (fn?: () => void) => fn && (() => { fn(); close(); });

  return (
    <ControlGroup label={t('display.keyGroup')} overridden={numOverridden}>
      <Popover opened={opened} onChange={(o) => { if (!o) close(); }} trapFocus returnFocus width="min(90vw, 440px)">
        <Popover.Target>
          <Button size={size} px={dense ? 'xs' : undefined} data-testid="key-display" opacity={nashville ? 0.5 : undefined} onClick={toggle}
            rightSection={<IconChevronDown size={16} aria-hidden />}>
            <span>{keyOnly ? <VisuallyHidden>{t('display.key')}</VisuallyHidden> : t('display.key')}{' '}<Text span inherit fw={600} c="var(--cv-chord)" ff="var(--font-chord)">{currentKey || '?'}</Text></span>
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <KeyPicker currentKey={currentKey} onPickKey={onPickKey} isModified={isModified}
            onSaveOnline={closeAfter(onSaveOnline)} onSaveLocal={closeAfter(onSaveLocal)} />
        </Popover.Dropdown>
      </Popover>
      {onNashvilleChange && (
        <Button size={size} px={dense ? 'xs' : undefined} variant={nashville ? 'filled' : undefined} aria-label={t('display.numberNotation')} aria-pressed={!!nashville}
          disabled={nashvilleDisabled} onClick={() => onNashvilleChange(!nashville)}>
          123
        </Button>
      )}
    </ControlGroup>
  );
}

export function TextSizeGroup({ onFontChange, overridden, size = 'md', dense }: { onFontChange: (delta: number) => void; overridden?: boolean; size?: ControlSize; dense?: boolean }) {
  const { t } = useI18n();
  return (
    <ControlGroup label={t('display.textSize')} overridden={overridden}>
      <Button size={size} px={dense ? 'xs' : undefined} aria-label={t('display.smaller')} onClick={() => onFontChange(-1)}>{t('display.smallerSymbol')}</Button>
      <Button size={size} px={dense ? 'xs' : undefined} aria-label={t('display.larger')} onClick={() => onFontChange(1)}>{t('display.largerSymbol')}</Button>
    </ControlGroup>
  );
}

export function FitButton({ onAutoFit, size = 'md', dense, iconOnly }: { onAutoFit: () => void; size?: ControlSize; dense?: boolean; iconOnly?: boolean }) {
  const { t } = useI18n();
  if (iconOnly) {
    return (
      <ActionIcon size={`input-${size}`} variant="light" aria-label={t('display.fit')} title={t('display.fitHint')} onClick={onAutoFit}>
        <IconArrowsMaximize size={20} aria-hidden />
      </ActionIcon>
    );
  }
  return (
    <Button size={size} px={dense ? 'xs' : undefined} onClick={onAutoFit} title={t('display.fitHint')} leftSection={dense ? undefined : <IconArrowsMaximize size={18} aria-hidden />}>
      {t('display.fit')}
    </Button>
  );
}

interface ColumnsToggleProps {
  twoCol: boolean;
  canUseTwoCol: boolean;
  onTwoColToggle: () => void;
  overridden?: boolean;
  size?: ControlSize;
}

export function ColumnsToggle({ twoCol, canUseTwoCol, onTwoColToggle, overridden, size = 'md' }: ColumnsToggleProps) {
  const { t, tReplace } = useI18n();
  const hint = canUseTwoCol ? undefined : tReplace('display.columnsWidth', { width: TWO_COL_MIN_WIDTH });
  return (
    <OverrideDot on={canUseTwoCol && overridden}>
      <ActionIcon size={`input-${size}`} variant={twoCol ? 'filled' : 'light'} aria-label={t('display.columns')} aria-pressed={twoCol}
        disabled={!canUseTwoCol} aria-description={hint} onClick={onTwoColToggle} title={hint ?? (twoCol ? t('display.singleColumn') : t('display.multiColumn'))}>
        <IconLayoutColumns size={20} aria-hidden />
      </ActionIcon>
    </OverrideDot>
  );
}
