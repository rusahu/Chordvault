import { formatBpm } from '../lib/format';
import { ActionIcon, Button, Divider, Group, Menu, Stack, Text, Title } from '@mantine/core';
import { IconArrowLeft, IconBrandYoutube, IconChevronLeft, IconChevronRight, IconPencil, IconX } from '@tabler/icons-react';
import { useMediaQuery } from '@mantine/hooks';
import type { ReactNode } from 'react';
import type { PlaybackLayout } from '../hooks/usePlaybackLayout';
import type { PlaybackNav } from './PlaybackDock';
import { PlaybackEditItems, type PlaybackEditItemsProps } from './PlaybackEditItems';
import { SetlistDefaultsButton } from './SetlistDefaultsButton';
import { Toolbar, type ToolbarProps } from './Toolbar';
import { useI18n } from '../context/I18nContext';

interface PlaybackTopBarProps extends PlaybackEditItemsProps {
  layout: PlaybackLayout;
  title: string;
  position: string;
  nav: PlaybackNav;
  onExit: () => void;
  toolbar: ToolbarProps;
  more: ReactNode;
  bpm?: number | null;
  youtubeUrl?: string | null;
}

function TitleBlock({ title, position, layout, bpm }: { title: string; position: string; layout: PlaybackLayout; bpm?: number | null }) {
  const compact = layout !== 'desktop';
  return (
    <Stack gap={0} className="playback-title" align={compact ? 'center' : undefined} ta={compact ? 'center' : undefined} flex={compact ? 1 : '0 1 auto'} miw={compact ? 0 : 140} px={6}>
      <Title order={1} className="playback-title-main" fz={layout === 'phone' ? 18 : 21} lh={1.15}>{title}</Title>
      <Text span size="sm" c="dimmed" fw={500}>{position}{bpm ? <>, <Text span inherit>{formatBpm(bpm)}</Text></> : null}</Text>
    </Stack>
  );
}

export function PlaybackTopBar({ layout, title, position, nav, onExit, toolbar, more, bpm, youtubeUrl, onEdit, onEditEntry }: PlaybackTopBarProps) {
  const { t } = useI18n();
  const roomy = useMediaQuery('(min-width: 1200px)', true, { getInitialValueInEffect: false });
  if (layout === 'desktop') {
    const editLabel = onEditEntry ? t('songEdit.editSong') : t('setlist.editLibrarySong');
    const pencil = (
      <ActionIcon size="input-md" aria-label={editLabel} title={editLabel} onClick={onEditEntry ? undefined : onEdit}>
        <IconPencil size={22} aria-hidden />
      </ActionIcon>
    );
    return (
      <Group component="header" className="action-bar playback-topbar" data-no-swipe gap="xs" wrap="nowrap" mih={72} px={20} bg="var(--cv-band)">
        <Button variant="subtle" size="md" px="sm" className="btn-exit" leftSection={<IconArrowLeft size={20} aria-hidden />} onClick={onExit}>{t('setlist.exit')}</Button>
        <Divider orientation="vertical" my={14} />
        <ActionIcon size="input-md" aria-label={t('display.previousSong')} disabled={!nav.hasPrev} onClick={nav.onPrev}><IconChevronLeft size={22} aria-hidden /></ActionIcon>
        <TitleBlock title={title} position={position} layout={layout} bpm={bpm} />
        <ActionIcon size="input-md" aria-label={t('display.nextSong')} disabled={!nav.hasNext} onClick={nav.onNext}><IconChevronRight size={22} aria-hidden /></ActionIcon>
        {youtubeUrl && (
          <ActionIcon component="a" href={youtubeUrl} target="_blank" rel="noopener" size="input-md" aria-label={t('display.watchYoutube')} title={t('display.watchYoutube')}>
            <IconBrandYoutube size={22} aria-hidden />
          </ActionIcon>
        )}
        {onEditEntry ? (
          <Menu position="bottom-end" shadow="md" width={240}>
            <Menu.Target>{pencil}</Menu.Target>
            <Menu.Dropdown><PlaybackEditItems onEdit={onEdit} onEditEntry={onEditEntry} /></Menu.Dropdown>
          </Menu>
        ) : onEdit && pencil}
        <Group flex={1} justify="flex-end" wrap="nowrap">
          <Toolbar {...toolbar} dense={!roomy} />
        </Group>
      </Group>
    );
  }
  return (
    <Group component="header" className="action-bar playback-topbar compact" data-no-swipe gap={4} wrap="nowrap" justify="space-between" mih={60} px={8} bg="var(--cv-band)">
      <ActionIcon size="input-md" className="btn-exit" aria-label={t('display.exit')} onClick={onExit}><IconX size={22} aria-hidden /></ActionIcon>
      <TitleBlock title={title} position={position} layout={layout} />
      <Group gap={0} wrap="nowrap">
        {toolbar.settingsPanel && <SetlistDefaultsButton panel={toolbar.settingsPanel} />}
        {more}
      </Group>
    </Group>
  );
}
