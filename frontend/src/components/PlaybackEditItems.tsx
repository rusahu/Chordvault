import { Menu } from '@mantine/core';
import { IconPencil, IconPlaylist } from '@tabler/icons-react';
import { useI18n } from '../context/I18nContext';

export interface PlaybackEditItemsProps {
  onEdit?: () => void;
  onEditEntry?: () => void;
}

export function PlaybackEditItems({ onEdit, onEditEntry }: PlaybackEditItemsProps) {
  const { t } = useI18n();
  return (
    <>
      {onEditEntry && <Menu.Item mih={44} leftSection={<IconPlaylist size={16} aria-hidden />} onClick={onEditEntry}>{t('setlist.editEntry')}</Menu.Item>}
      {onEdit && <Menu.Item mih={44} leftSection={<IconPencil size={16} aria-hidden />} onClick={onEdit}>{t('setlist.editLibrarySong')}</Menu.Item>}
    </>
  );
}
