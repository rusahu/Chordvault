import { Badge, Group, Modal } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { ListCard } from './ListCard';
import { CardGrid } from './CardGrid';
import { useFocusReturn } from '@mantine/hooks';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { showStatusNotification as toast } from '../lib/notifications';
import { useSetlistStore } from '../hooks/useSetlistStore';
import { notifyError } from '../lib/errors';
import { modals } from '@mantine/modals';
import { useStackedModalProps } from '../hooks/useStackedModalProps';
import { openSetlistNameModal } from './appModals';
import type { SetlistListItem } from '../types';
import { formatSongCount } from '../lib/format';
import { VISIBILITY } from '../lib/constants';
import { localSetlistToListItem } from '../lib/setlists';

interface AddToSetlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  songId: number;
  songTitle: string;
  songArtist: string;
  songVisibility?: string;
  targetKey: string | null;
  nashville: boolean;
}

export function AddToSetlistModal({
  isOpen,
  onClose,
  songId,
  songTitle,
  songArtist,
  songVisibility,
  targetKey,
  nashville,
}: AddToSetlistModalProps) {
  const stacked = useStackedModalProps();
  useFocusReturn({ opened: isOpen });
  const apiCall = useApi();
  const { user } = useAuth();
  const { t } = useI18n();
  const store = useSetlistStore(!user);
  const song = { id: songId, title: songTitle, artist: songArtist };
  const pick = { targetKey, nashville };
  const [userSetlists, setUserSetlists] = useState<SetlistListItem[]>([]);
  const openSession = useRef(0);
  useEffect(() => {
    openSession.current += 1;
    return () => { openSession.current += 1; };
  }, [isOpen]);

  const loadSetlists = useCallback(async () => {
    const session = openSession.current;
    if (user) {
      try {
        const sls = await apiCall<SetlistListItem[]>('GET', '/api/setlists');
        if (session === openSession.current) setUserSetlists(sls);
      } catch { /* ignore */ }
    } else {
      setUserSetlists(store.setlists.map(localSetlistToListItem));
    }
  }, [user, apiCall, store.setlists]);

  useEffect(() => {
    if (isOpen) {
      loadSetlists();
    }
  }, [isOpen, loadSetlists]);

  const addSong = async (session: number, target: string | Promise<string>) => {
    try {
      await store.addSong(await target, song, pick);
      if (session !== openSession.current) return;
      onClose();
      toast(t('setlist.songAdded'), 'success');
    } catch (error) {
      if (session === openSession.current) notifyError(error);
    }
  };

  const addToExisting = (target: SetlistListItem) => {
    const session = openSession.current;
    const add = () => { if (session === openSession.current) void addSong(session, String(target.id)); };
    if (user && songVisibility === VISIBILITY.PRIVATE && target.visibility === VISIBILITY.PUBLIC) {
      modals.openConfirmModal({
        children: t('setlist.privateWarning'),
        labels: { confirm: t('common.continue'), cancel: t('common.cancel') },
        onConfirm: add,
      });
    } else add();
  };

  const createAndAdd = () => {
    const session = openSession.current;
    openSetlistNameModal(t('setlist.enterName'), name => {
      if (session === openSession.current) return addSong(session, store.create(name));
    });
  };

  return (
    <Modal opened={isOpen} onClose={onClose} title={t('setlist.addToSetlist')} returnFocus={false} {...stacked}>
      <CardGrid>
        <ListCard title={<Group component="span" gap={6}><IconPlus size={16} aria-hidden />{t('setlist.newSetlist')}</Group>} onClick={createAndAdd} />
        {userSetlists.map((sl) => (
          <ListCard
            key={sl.id}
            title={sl.name}
            meta={formatSongCount(sl.song_count, t)}
            onClick={() => addToExisting(sl)}
          >
            {sl.visibility === VISIBILITY.PUBLIC && (
              <Badge size="sm">{t('common.public')}</Badge>
            )}
          </ListCard>
        ))}
      </CardGrid>
    </Modal>
  );
}
