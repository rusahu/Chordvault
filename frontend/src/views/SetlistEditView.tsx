import { useDraftReloadGuard } from '../hooks/useReloadOnUpdate';
import { useLibraryRead } from '../hooks/useLibraryRead';
import { useOffline } from '../context/OfflineContext';
import { useSetlistEvictions } from '../hooks/useSetlistEvictions';
import { useBusyAction } from '../hooks/useBusyAction';
import { useSetlistMetadataSave } from '../hooks/useSetlistMetadataSave';
import { StatusText } from '../components/StatusText';
import { LocalRemovalSnapshot } from '../lib/LocalRemovalSnapshot';
import { useWriteLock } from '../hooks/useWriteLock';
import { IconMusic, IconPencil } from '@tabler/icons-react';
import { BackButton } from '../components/BackButton';
import { Switch, Button, TextInput, Group, Box, Text, Title, Stack, Center } from '@mantine/core';
import { useCopyNotification } from '../hooks/useCopyNotification';
import { useState, useEffect, useCallback, useRef, useLayoutEffect } from 'react';
import { confirmAction, notifyError } from '../lib/errors';
import { ApiError, isServerUnreachable } from '../lib/api';
import { formatSetlistDate } from '../lib/format';
import { stepKey } from '../lib/keys';
import { entryStartKey } from '../lib/setlistKeys';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { showStatusNotification as toast } from '../lib/notifications';
import { useSetlistStore } from '../hooks/useSetlistStore';
import { formatLocalEntry, localSetlistToSetlist, maskRemovedSongs } from '../lib/setlists';
import { SongPicker } from '../components/SongPicker';
import { Loading } from '../components/Loading';
import { EmptyState } from '../components/EmptyState';
import { SetlistEntryCard } from '../components/SetlistEntryCard';
import type { LocalSetlist, Setlist, SongListItem } from '../types';
import { useDragReorder } from '../hooks/useDragReorder';
import { songEditFromSetlist } from '../lib/songEditRoute';
import { isLocalSetlistId, setlistHash, setlistPlayParams, type Navigate } from '../lib/routes';
import { VISIBILITY } from '../lib/constants';

interface SetlistEditViewProps {
  setlistId: number | string;
  navigate: Navigate;
}

export function SetlistEditView({ setlistId, navigate }: SetlistEditViewProps) {
  const { getSetlistForViewer } = useLibraryRead();
  const { readOnly } = useOffline();
  const { removedSongs } = useSetlistEvictions(setlistId);
  const isWriteLocked = useWriteLock();
  const { user } = useAuth();
  const { t, tReplace } = useI18n();
  const copyWithFeedback = useCopyNotification(t('setlist.linkCopied', 'Link copied to clipboard'));
  const isLocal = isLocalSetlistId(setlistId);
  const store = useSetlistStore(isLocal);
  const { getOne } = store;
  const id = String(setlistId);
  const [setlist, setSetlist] = useState<(Setlist & { localSource?: LocalSetlist }) | null>(null);
  const isEditable = !readOnly && (isLocal || (setlist?.user_id != null && user != null && setlist.user_id === user.id));
  const { active, run: runRemoval, busy: removing } = useBusyAction();
  const { busy: reordering, run: runReorder } = useBusyAction();
  const focusRow = useRef<number | null>(null);
  const addSongsButton = useRef<HTMLButtonElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { metadata, nameInput, status, saveMeta, afterSave, saving, dirty } =
    useSetlistMetadataSave({ setlist, setSetlist, persist: store.saveMeta, isEditable });
  const { setValues: setMetadata } = metadata;
  useDraftReloadGuard(dirty || saving || reordering);

  const preserveName = dirty || saving;
  const currentView = useRef({ id, isEditable, entries: setlist?.entries ?? [], preserveName });

  const load = useCallback(async (entriesOnly = false, fallbackEntries?: Setlist['entries']) => {
    if (isLocal) {
      const sl = getOne(String(setlistId));
      if (!sl) { navigate(user ? 'setlists' : 'public-setlists', {}, { leave: true }); return; }
      if (!entriesOnly || !currentView.current.preserveName) {
        setMetadata({ name: sl.name, visibility: false, event_date: '' });
      }
      setSetlist({ ...localSetlistToSetlist(sl, sl.entries.map(formatLocalEntry)), localSource: sl });
      return;
    }

    try {
      const sl = await getSetlistForViewer(Number(setlistId), { fresh: true });
      if (!active.current) return;
      if (!entriesOnly) setMetadata({ name: sl.name, visibility: sl.visibility === VISIBILITY.PUBLIC, event_date: sl.event_date || '' });
      setSetlist(prev => entriesOnly && prev ? { ...prev, entries: sl.entries } : sl);
    } catch (e) {
      if (!active.current) return;
      if (fallbackEntries && (!(e instanceof ApiError) || isServerUnreachable(e))) {
        setSetlist(prev => prev && { ...prev, entries: fallbackEntries });
        return;
      }
      notifyError(e);
      navigate(user ? 'setlists' : 'public-setlists', {}, { leave: true });
    }
  }, [getSetlistForViewer, navigate, setlistId, user, isLocal, getOne, setMetadata, active]);

  useEffect(() => { load(); }, [load]);

  const {
    items: orderedEntries,
    dragProps,
    handleProps,
    draggedIdx,
  } = useDragReorder(
    setlist?.entries || [],
    async (newEntries) => {
      if (!isEditable || isWriteLocked() || !setlist) {
        await load(true);
        return false;
      }
      return runReorder(async () => {
        setSetlist(prev => prev && { ...prev, entries: newEntries });
        try {
          await store.reorder(id, newEntries, setlist.entries, setlist.localSource);
        } catch (error) {
          if (active.current) await load(true, setlist.entries);
          throw error;
        }
        if (isLocal && active.current) await load(true);
      });
    },
    !isEditable || reordering || removing
  );
  const reorderedEntries = maskRemovedSongs(orderedEntries, removedSongs);

  useLayoutEffect(() => {
    currentView.current = { id, isEditable, entries: orderedEntries, preserveName };
  }, [id, isEditable, orderedEntries, preserveName]);

  useEffect(() => {
    if (focusRow.current === null) return;
    const idx = Math.min(focusRow.current, orderedEntries.length - 1);
    focusRow.current = null;
    const button = document.querySelector<HTMLButtonElement>(`#setlist-entries [data-index="${idx}"] .card-primary-action`);
    (button ?? addSongsButton.current)?.focus();
  }, [orderedEntries]);

  const deleteSetlist = () => {
    if (isWriteLocked()) return;
    confirmAction(t('setlist.confirmDelete'), async () => {
      await store.remove(id);
      toast(t('setlist.deleted'), 'success');
      navigate(isLocal && !user ? 'public-setlists' : 'setlists', {}, { leave: true });
    });
  };

  const removeEntry = (entryId: number | string, idx: number) => {
    const entry = reorderedEntries[idx];
    if (!setlist || !isEditable || isWriteLocked() || reordering || removing || entry?.entry_id !== entryId) return;
    const snapshot = setlist.localSource && new LocalRemovalSnapshot(setlist.localSource, idx);
    const message = tReplace('setlist.confirmRemoval', { position: idx + 1, title: entry.title });
    confirmAction(message, () => runRemoval(async () => {
      const view = currentView.current;
      if (view.id !== id || !view.isEditable || isWriteLocked() || view.entries[idx]?.entry_id !== entryId) return;
      await store.removeEntry(id, entryId, snapshot);
      if (!active.current) return;
      focusRow.current = idx;
      if (isLocal) void load(true);
      else setSetlist(prev => prev && { ...prev, entries: prev.entries.filter(e => e.entry_id !== entryId) });
      toast(t('setlist.songRemoved'), 'success');
    }, error => {
      if (!active.current) return;
      notifyError(error);
      if (isLocal) void load(true);
    }), {
      labels: { cancel: t('common.cancel'), confirm: t('setlist.removeSong', 'Remove') },
      title: t('setlist.removeTitle'),
      withCloseButton: false,
      cancelProps: { 'data-autofocus': true, mih: 'var(--touch-target)' },
      confirmProps: { mih: 'var(--touch-target)' },
    });
  };

  const addSong = async (song: SongListItem) => {
    if (isWriteLocked()) return;
    try {
      await store.addSong(id, song);
      toast(t('setlist.songAdded'), 'success');
      setPickerOpen(false);
      void load(true);
    } catch (e) { notifyError(e); }
  };

  const handleStepEntryKey = async (entryId: number | string, idx: number, direction: 1 | -1) => {
    if (isWriteLocked() || reordering || !setlist) return;
    const current = entryStartKey(reorderedEntries[idx]);
    if (!current) return;
    const newKey = stepKey(current, direction);
    try {
      await store.setEntryKey(id, entryId, idx, newKey);
      if (isLocal) void load(true);
      else setSetlist(prev => prev && {
        ...prev, entries: prev.entries.map(e => e.entry_id === entryId ? { ...e, target_key: newKey } : e),
      });
    } catch (e) { notifyError(e); }
  };

  const leaveWithMetadata = (leave: (sl: Setlist) => void) => {
    if (reordering) return;
    afterSave(sl => {
      if (currentView.current.entries === orderedEntries) leave(sl);
    });
  };

  const play = (idx: number) => leaveWithMetadata(sl => {
    if (isLocal) {
      if (getOne(String(setlistId))?.entries.length) navigate('setlist-play', setlistPlayParams(setlistId, idx));
    } else if (reorderedEntries[idx]) {
      navigate('setlist-play', setlistPlayParams(setlistId, idx, reorderedEntries[idx].entry_id),
        { playback: { ...sl, entries: reorderedEntries } });
    }
  });

  const editSong = (idx: number) => leaveWithMetadata(() => {
    navigate('song-edit', songEditFromSetlist(reorderedEntries[idx].song_id, 'setlist-edit', setlistId));
  });

  const copyShareLink = () => {
    const url = window.location.origin + window.location.pathname + setlistHash(setlistId);
    copyWithFeedback(url);
  };

  const canEditSongs = !!user && !readOnly;

  if (!setlist) return <Loading />;
  const date = isEditable ? '' : formatSetlistDate(setlist, t);

  return (
    <>
      <Box mb="lg">
        <Group className="action-bar setlist-toolbar" justify="space-between" mb="md">
          <BackButton onClick={() => navigate(isEditable ? 'setlists' : 'public-setlists', {}, { leave: true })}>{t('songView.back')}</BackButton>
          <Group gap="xs">
            {setlist.entries.length > 0 && (
              <Button size="xs" disabled={reordering} onClick={() => play(0)}>{t('setlist.play')}</Button>
            )}
            {!isLocal && setlist.visibility === VISIBILITY.PUBLIC && (
              <Button variant="default" size="xs" onClick={copyShareLink}>{t('setlist.share')}</Button>
            )}
            {isEditable && <Button color="red" size="xs" disabled={reordering} onClick={deleteSetlist}>{t('admin.delete')}</Button>}
          </Group>
        </Group>
        <Box mb={12}>
          {!isEditable ? (
            <Title order={1} fz={32} lh={1.6} lts="-0.015em">{setlist.name}</Title>
          ) : (
            <Stack gap={4}>
              <TextInput
                ref={nameInput}
                label={<Group component="span" gap={4}><IconPencil size={16} aria-hidden />{t('setlist.name')}</Group>}
                variant="unstyled"
                id="setlist-name-input"
                className="setlist-name-input"
                styles={{ input: { fontSize: 32, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.3, height: 'auto', minHeight: 44, paddingBlock: 4 } }}
                {...metadata.getInputProps('name')}
                onBlur={saveMeta}
                onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              />
              <Group gap="xs" mih={22}>
                {metadata.errors.name && (
                  <Button mih="var(--touch-target)" variant="subtle" onClick={() => {
                    metadata.setFieldValue('name', setlist.name);
                    saveMeta();
                  }}>{t('setlist.restoreName')}</Button>
                )}
                {saving ? <Text size="sm" c="dimmed" role="status">{t('setlist.saving')}</Text> : (
                  <>
                    <StatusText status={status} />
                    {status?.error && <Button mih="var(--touch-target)" variant="default" onClick={saveMeta}>{t('common.retry')}</Button>}
                  </>
                )}
              </Group>
            </Stack>
          )}
        </Box>
        <Group gap={16} mt={12} py={8}>
          {isLocal ? (
            <Text span fz={13} c="dimmed">Local Setlist (Saved in Browser)</Text>
          ) : !isEditable ? (
            <>
              {setlist.username && <Text span fz={13} c="dimmed">By {setlist.display_name || '@' + setlist.username}</Text>}
              {date && <Text span fz={13} c="dimmed" ml={8}>{date}</Text>}
            </>
          ) : (
            <>
              <Switch label={t('setlist.visibility')} id="setlist-visibility" checked={metadata.values.visibility} onChange={(event) => { metadata.setFieldValue('visibility', event.currentTarget.checked); saveMeta(); }}  />
              <TextInput aria-label={t('setlist.date')} type="date" id="setlist-date" value={metadata.values.event_date} onChange={(event) => { metadata.setFieldValue('event_date', event.currentTarget.value); saveMeta(); }} />
            </>
          )}
        </Group>
      </Box>

      {setlist.entries.length === 0 ? (
        <EmptyState icon={<IconMusic size={56} aria-hidden />} text={t('setlist.noSongsYet')} />
      ) : (
        <Stack gap={12} mt={24} id="setlist-entries">
          {reorderedEntries.map((entry, idx) => (
            <SetlistEntryCard
              key={entry.entry_id}
              entry={entry}
              idx={idx}
              isEditable={isEditable}
              isLocal={isLocal}
              onRemove={removeEntry}
              onStepKey={handleStepEntryKey}
              onClick={play}
              onEdit={canEditSongs && !entry.is_private_placeholder ? editSong : undefined}
              dragProps={isEditable ? dragProps(idx) : undefined}
              handleProps={isEditable ? handleProps(idx) : undefined}
              isDragging={draggedIdx === idx}
            />
          ))}
        </Stack>
      )}

      {isEditable && (
        <Center mt={20}>
          <Button mih="var(--touch-target)" ref={addSongsButton} disabled={reordering} onClick={() => setPickerOpen(true)}>{t('setlist.addSongs')}</Button>
        </Center>
      )}

      <SongPicker opened={pickerOpen} onPick={addSong} onClose={() => setPickerOpen(false)} />
    </>
  );
}
