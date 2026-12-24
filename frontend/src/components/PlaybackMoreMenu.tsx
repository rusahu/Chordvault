import { useI18n } from '../context/I18nContext';
import { formatBpm } from '../lib/format';
import { ActionIcon, Menu, VisuallyHidden } from '@mantine/core';
import { IconBrandYoutube, IconCheck, IconDots, IconDownload, IconRestore } from '@tabler/icons-react';
import { PlaybackEditItems, type PlaybackEditItemsProps } from './PlaybackEditItems';

interface PlaybackMoreMenuProps extends PlaybackEditItemsProps {
  nashville: boolean;
  nashvilleDisabled?: boolean;
  onNashvilleChange: (checked: boolean) => void;
  onExportPdf?: () => void;
  onReset: () => void;
  canReset: boolean;
  bpm?: number | null;
  youtubeUrl?: string | null;
}

export function PlaybackMoreMenu({ nashville, nashvilleDisabled, onNashvilleChange, onExportPdf, onReset, canReset, bpm, youtubeUrl, onEdit, onEditEntry }: PlaybackMoreMenuProps) {
  const { t } = useI18n();
  return (
    <Menu position="bottom-end" shadow="md" width={240}>
      <Menu.Target>
        <ActionIcon size="input-md" aria-label={t('display.more')}><IconDots size={22} aria-hidden /></ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {bpm ? <Menu.Label>{formatBpm(bpm)}</Menu.Label> : null}
        <Menu.Item disabled={nashvilleDisabled} onClick={() => onNashvilleChange(!nashville)} rightSection={nashville ? <IconCheck size={16} aria-hidden /> : null}>
          {t('display.numberNotation')}<VisuallyHidden>{nashville ? t('display.on') : t('display.off')}</VisuallyHidden>
        </Menu.Item>
        {onExportPdf && <Menu.Item leftSection={<IconDownload size={16} aria-hidden />} onClick={onExportPdf}>{t('display.exportPdf')}</Menu.Item>}
        <Menu.Item leftSection={<IconRestore size={16} aria-hidden />} disabled={!canReset} onClick={onReset}>{t('display.resetLayout')}</Menu.Item>
        <PlaybackEditItems onEdit={onEdit} onEditEntry={onEditEntry} />
        {youtubeUrl && <Menu.Item component="a" href={youtubeUrl} target="_blank" rel="noopener" leftSection={<IconBrandYoutube size={16} aria-hidden />}>{t('display.watchYoutube')}</Menu.Item>}
      </Menu.Dropdown>
    </Menu>
  );
}
