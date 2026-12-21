import { useMemo } from 'react';
import { Badge, Box, Button, VisuallyHidden, CloseButton, Flex, Group, Text } from '@mantine/core';
import { IconGripVertical, IconLock, IconPencil } from '@tabler/icons-react';
import { parseChordPro, playInKey } from '../lib/chords';
import { entryContent } from '../lib/setlistKeys';
import type { SetlistEntry } from '../types';
import { VISIBILITY } from '../lib/constants';
import { useI18n } from '../context/I18nContext';
import { cardButtonProps } from '../lib/cardButton';
import { CardTitle } from './CardTitle';
import { CardMeta } from './CardMeta';

interface SetlistEntryCardProps {
  entry: SetlistEntry;
  idx: number;
  isEditable: boolean;
  isLocal: boolean;
  onRemove: (entryId: number | string, idx: number) => void;
  onStepKey: (entryId: number | string, idx: number, direction: 1 | -1) => void;
  onClick: (idx: number) => void;
  onEdit?: (idx: number) => void;
  dragProps?: React.HTMLAttributes<HTMLDivElement>;
  handleProps?: React.HTMLAttributes<HTMLDivElement>;
  isDragging?: boolean;
}

export function SetlistEntryCard({
  entry,
  idx,
  isEditable,
  isLocal,
  onRemove,
  onStepKey,
  onClick,
  onEdit,
  dragProps,
  handleProps,
  isDragging,
}: SetlistEntryCardProps) {
  const { t } = useI18n();
  const content = entryContent(entry);
  const song = useMemo(() => parseChordPro(content), [content]);
  const { currentKey: keyDisplay, sourceKey } = useMemo(() => playInKey(song, entry.target_key), [song, entry.target_key]);
  const canStep = !!(entry.target_key || sourceKey);

  return (
    <Flex
      className={`song-card mantine-focus-auto setlist-song-item ${isDragging ? 'dragging' : ''}`}
      align="center"
      wrap="wrap"
      columnGap={{ base: 6, xs: 12 }}
      rowGap={{ base: 4, xs: 12 }}
      px={{ base: 12, xs: 20 }}
      py={{ base: 10, xs: 12 }}
      mih={72}
      {...cardButtonProps(() => onClick(idx))}
      {...dragProps}
    >
      {isEditable && (
        <Box
          className="setlist-drag-handle"
          mr={{ base: 0, xs: 16 }}
          onClick={(e) => e.stopPropagation()}
          {...handleProps}
          title={t('admin.dragToReorder')}
        >
          <IconGripVertical size={20} aria-hidden />
        </Box>
      )}
      <Text component="div" fz={15} fw={700} c="dimmed" ta="center" mr={{ base: 4, xs: 16 }} w={{ base: 20, xs: 24 }} style={{ fontVariantNumeric: 'tabular-nums' }}>{idx + 1}</Text>
      <Box className="song-card-info" flex={1} miw={0}>
        <CardTitle>
          {entry.title}
          {entry.visibility === VISIBILITY.PRIVATE && (
            <Badge ml={8} px={8} title="Private"><IconLock size={14} aria-hidden /><VisuallyHidden>Private</VisuallyHidden></Badge>
          )}
          {!isLocal && isEditable && entry.content_override && (
            <Badge ml={8}>{t('setlist.edited')}</Badge>
          )}
        </CardTitle>
        <CardMeta>
          {entry.artist ? `${entry.artist} · ` : ''}
          {keyDisplay}
        </CardMeta>
      </Box>
      {(isEditable || onEdit) && (
        <Group className="setlist-entry-controls" gap={4} wrap="nowrap" justify="flex-end" w={{ base: '100%', xs: 'auto' }} onClick={(e) => e.stopPropagation()}>
          {onEdit && (
            <Button variant="default" size="xs" leftSection={<IconPencil size={14} aria-hidden />} onClick={() => onEdit(idx)}>
              {t('songView.edit')}
            </Button>
          )}
          {isEditable && (
            <>
              <Button variant="default" size="xs" disabled={!canStep} onClick={() => onStepKey(entry.entry_id, idx, -1)}>
                &#9837;
              </Button>
              <Button variant="default" size="xs" disabled={!canStep} onClick={() => onStepKey(entry.entry_id, idx, 1)}>
                &#9839;
              </Button>
            </>
          )}
        </Group>
      )}
      {isEditable && (
        <CloseButton
          size="lg"
          aria-label="Remove"
          title="Remove"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(entry.entry_id, idx);
          }}
        />
      )}
    </Flex>
  );
}

