import type { Navigate } from '../lib/routes';
import { Badge, Button, Group, VisuallyHidden } from '@mantine/core';
import { IconLock } from '@tabler/icons-react';
import { formatBpm } from '../lib/format';
import { KeyBadge } from './KeyBadge';
import { ListCard } from './ListCard';
import type { SongListItem } from '../types';
import { LanguageBadge } from './LanguageBadge';
import { TagBadges } from './TagBadges';
import { VISIBILITY } from '../lib/constants';
import { useI18n } from '../context/I18nContext';

interface SongCardProps {
  song: SongListItem;
  isOwner?: boolean;
  onClick: () => void;
  onEdit?: () => void;
}

export function SongCard({ song, isOwner, onClick, onEdit }: SongCardProps) {
  const { t, tReplace } = useI18n();
  const hasBadges = song.tags || song.language || (song.version_count ?? 0) > 1 || song.visibility === VISIBILITY.PRIVATE;
  return (
    <ListCard
      title={song.title}
      meta={(song.artist || song.key || !!song.bpm) && (
        <Group gap={6}>
          {song.artist && <span>{song.artist}</span>}
          {song.key && <KeyBadge songKey={song.key} />}
          {!!song.bpm && <span>{formatBpm(song.bpm)}</span>}
        </Group>
      )}
      onClick={onClick}
      actions={isOwner && onEdit && (
        <Button variant="default" size="xs" aria-label={`${t('songView.edit')} ${song.title}`} onClick={onEdit}>
          {t('songView.edit')}
        </Button>
      )}
    >
      {hasBadges && (
        <Group gap={6} mt={8}>
          <TagBadges tags={song.tags} />
          {(song.version_count ?? 0) > 1 && <Badge variant="filled">{tReplace('songs.versionCount', { count: song.version_count ?? 0 })}</Badge>}
          {song.language && <LanguageBadge code={song.language} />}
          {song.visibility === VISIBILITY.PRIVATE && <Badge px={8} title={t('common.private')}><IconLock size={14} aria-hidden /><VisuallyHidden>{t('common.private')}</VisuallyHidden></Badge>}
        </Group>
      )}
    </ListCard>
  );
}

interface SongCardsProps {
  songs: SongListItem[];
  navigate: Navigate;
  isOwner: (song: SongListItem) => boolean;
  readOnly: boolean;
}

export function SongCards({ songs, navigate, isOwner, readOnly }: SongCardsProps) {
  return songs.map(song => (
    <SongCard
      key={song.id}
      song={song}
      isOwner={isOwner(song)}
      onClick={() => navigate('song-view', { id: String(song.id) })}
      onEdit={readOnly ? undefined : () => navigate('song-edit', { id: String(song.id) })}
    />
  ));
}
