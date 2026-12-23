import { setlistPlayParams, type Navigate } from '../lib/routes';
import { Button } from '@mantine/core';
import type { SetlistListItem } from '../types';
import { useI18n } from '../context/I18nContext';
import { ListCard } from './ListCard';
import { formatSetlistDate, formatSongCount } from '../lib/format';

interface SetlistCardProps {
  setlist: SetlistListItem;
  onClick: () => void;
  onPlay?: () => void;
  showUsername?: boolean;
}

export function SetlistCard({ setlist, onClick, onPlay, showUsername }: SetlistCardProps) {
  const { t } = useI18n();
  const date = formatSetlistDate(setlist, t);

  return (
    <ListCard
      className="setlist-card"
      title={setlist.name}
      meta={<>
        {showUsername && setlist.username && `${setlist.display_name || '@' + setlist.username} · `}
        {formatSongCount(setlist.song_count, t)}
        {date && ` · ${date}`}
      </>}
      onClick={onClick}
      actions={onPlay && setlist.song_count > 0 && (
        <Button variant="default" size="xs" aria-label={`${t('setlist.play')} ${setlist.name}`} onClick={onPlay}>
          {t('setlist.play')}
        </Button>
      )}
    />
  );
}

interface SetlistCardsProps {
  setlists: SetlistListItem[];
  navigate: Navigate;
  scope: 'mine' | 'public';
}

export function SetlistCards({ setlists, navigate, scope }: SetlistCardsProps) {
  return setlists.map(setlist => (
    <SetlistCard
      key={setlist.id}
      setlist={setlist}
      onClick={() => navigate('setlist-edit', { id: String(setlist.id) })}
      onPlay={scope === 'mine' ? () => navigate('setlist-play', setlistPlayParams(setlist.id)) : undefined}
      showUsername={scope === 'public'}
    />
  ));
}
