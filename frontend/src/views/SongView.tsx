import { useLibraryRead } from '../hooks/useLibraryRead';
import { useOffline } from '../context/OfflineContext';
import { useDisclosure } from '@mantine/hooks';
import { Alert, Badge, Button, NativeSelect, Group, Box, Text } from '@mantine/core';
import { IconBrandYoutube, IconLock, IconPencil, IconPlus } from '@tabler/icons-react';
import { BackButton } from '../components/BackButton';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useChordRenderer } from '../hooks/useChordRenderer';
import { useSongDisplay } from '../hooks/useDisplayPreferences';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { ChordSheet } from '../components/ChordSheet';
import { Toolbar } from '../components/Toolbar';
import { Loading } from '../components/Loading';
import { AddToSetlistModal } from '../components/AddToSetlistModal';
import { SongCorrections } from '../components/SongCorrections';
import { LanguageBadge } from '../components/LanguageBadge';
import type { Song, SongVersion } from '../types';
import { TagBadges } from '../components/TagBadges';
import { PageTitle } from '../components/PageTitle';
import { VISIBILITY } from '../lib/constants';
import { formatBpm, versionLabel } from '../lib/format';
import { errorMessage } from '../lib/errors';
import { ApiError } from '../lib/api';
import { usePdfExport } from '../hooks/usePdfExport';
import type { Navigate } from '../lib/routes';

interface SongViewProps {
  songId: number;
  navigate: Navigate;
}

export function SongView({ songId, navigate }: SongViewProps) {
  const { getSong, getVersions } = useLibraryRead();
  const { readOnly, state: offlineState } = useOffline();
  const revision = offlineState?.revision;
  const localRevision = offlineState?.localRevision;
  const removed = offlineState?.removedSongs?.includes(songId);
  const shownId = useRef<number | null>(null);
  const { user, isAdmin } = useAuth();
  const { t } = useI18n();
  const [loadError, setLoadError] = useState('');
  const [song, setSong] = useState<Song | null>(null);
  const [versions, setVersions] = useState<SongVersion[]>([]);
  const [addToSetlistOpen, addToSetlist] = useDisclosure(false);

  // A new download re-reads the same song in place; only a different song shows the loader.
  useEffect(() => {
    let active = true;
    const sameSong = shownId.current === songId;
    shownId.current = songId;
    if (removed) {
      setSong(null);
      setVersions([]);
      setLoadError(t('songView.unavailableMessage'));
      if (navigator.onLine === false) return;
    } else if (!sameSong) { setSong(null); setLoadError(''); }
    getSong(songId)
      .then((next) => { if (active) { setLoadError(''); setSong(next); } })
      .catch((e) => {
        // Re-reading the shown song: only the server saying it is gone or private replaces it.
        if (!active || (sameSong && !(e instanceof ApiError && (e.status === 403 || e.status === 404)))) return;
        setSong(null);
        setLoadError(errorMessage(e));
      });
    return () => { active = false; };
  }, [songId, getSong, user, revision, localRevision, removed, t]);

  useEffect(() => {
    if (!song) return;
    let active = true;
    getVersions(songId)
      .then((v) => { if (active) setVersions((prev) => (v.length > 1 ? v : prev.length ? [] : prev)); })
      .catch(() => {});
    return () => { active = false; };
  }, [song, songId, getVersions]);

  const content = song?.content || '';
  const chord = useChordRenderer(content);
  const { setTargetKey: resetChordKey, setNashville: resetChordNashville } = chord;
  const { savedFontSize, controls } = useSongDisplay(songId);

  useEffect(() => {
    resetChordKey(null);
    resetChordNashville(false);
  }, [songId, resetChordKey, resetChordNashville]);

  const shortcuts = useMemo(() => ({
    'ArrowUp': (e: KeyboardEvent) => { e.preventDefault(); chord.stepCurrentKey(1); },
    'ArrowDown': (e: KeyboardEvent) => { e.preventDefault(); chord.stepCurrentKey(-1); },
    '+': (e: KeyboardEvent) => { e.preventDefault(); chord.stepCurrentKey(1); },
    '-': (e: KeyboardEvent) => { e.preventDefault(); chord.stepCurrentKey(-1); },
    '0': () => chord.resetKey(),
    'n': () => chord.toggleNashville(!chord.nashville),
    'N': () => chord.toggleNashville(!chord.nashville),
  }), [chord]);

  useKeyboardShortcuts(shortcuts, !!song);

  const isOwner = user && song && user.username === song.username;

  const exportPdf = usePdfExport();
  const handleExportPdf = () => {
    if (!song) return;
    void exportPdf(t('songView.pdfExported'), async () => (await import('../lib/pdf-export')).exportSongPdf(song, {
      transpose: chord.transpose, nashville: chord.nashville, fontSize: savedFontSize,
    }));
  };

  if (loadError) return <Alert title={t('songView.unavailable')} color="red">{loadError}<Button mt="sm" display="block" onClick={() => navigate('browse', {}, { leave: true })}>{t('songView.backToSongs')}</Button></Alert>;
  if (!song) return <Loading />;

  return (
    <div lang={song.language || undefined}>
      <Box mb="lg">
        <Group className="action-bar song-toolbar" justify="space-between">
          <BackButton onClick={() => navigate(user ? 'my-songs' : 'browse', {}, { leave: true })}>{t('songView.back')}</BackButton>
          <Group gap="xs">
            {isOwner && (
              <Button disabled={readOnly} variant="default" size="xs" leftSection={<IconPencil size={14} aria-hidden />} onClick={() => navigate('song-edit', { id: String(song.id) })}>
                {t('songView.edit')}
              </Button>
            )}
            {user && !isOwner && song.visibility !== VISIBILITY.PRIVATE && (
              <>
                <Button disabled={readOnly} variant="default" size="xs" leftSection={<IconPlus size={14} aria-hidden />} onClick={() => navigate('song-edit', { id: String(song.id) })}>
                  {t('songEdit.createVersion')}
                </Button>
                <Button variant="default" size="xs" disabled={readOnly} leftSection={<IconPencil size={14} aria-hidden />} onClick={() => navigate('correction', { id: String(song.id) })}>
                  {t('songView.correction')}
                </Button>
              </>
            )}
            <Button variant="default" size="xs" disabled={readOnly} leftSection={<IconPlus size={14} aria-hidden />} onClick={addToSetlist.open}>
              {t('songView.addToSetlist')}
            </Button>
          </Group>
        </Group>
        <PageTitle order={1} className="song-view-title">{song.title}</PageTitle>
        {song.artist && <Text size="lg" c="dimmed" mt={4}>{song.artist}</Text>}
        <Group gap="xs" mt="xs">
          {!isOwner && song.username && <span className="song-view-by">{song.display_name || '@' + song.username}</span>}
          {song.bpm && <Badge>{formatBpm(song.bpm)}</Badge>}
          {song.language && <LanguageBadge code={song.language} />}
          {isOwner && song.visibility === VISIBILITY.PRIVATE && <Badge leftSection={<IconLock size={14} aria-hidden />}>{t('common.private')}</Badge>}
          {versions.length > 1 && (
            <Group gap="xs" wrap="nowrap">
              <Text component="label" htmlFor="song-version" size="xs" c="dimmed" fw={600}>{t('songView.version')}</Text>
              <NativeSelect
                id="song-version" size="xs"
                value={songId}
                onChange={(e) => navigate('song-view', { id: e.target.value })}
              >
                {versions.map((v, idx) => (
                  <option key={v.id} value={v.id}>
                    {versionLabel(v, idx)}
                  </option>
                ))}
              </NativeSelect>
            </Group>
          )}
        </Group>
      </Box>

      <Toolbar
        currentKey={chord.currentKey}
        nashville={chord.nashville}
        nashvilleDisabled={!chord.hasKey}
        onNashvilleChange={chord.toggleNashville}
        {...controls}
        onPickKey={chord.pickKey}
        onExportPdf={handleExportPdf}
        renderKey={songId}
      />

      <ChordSheet
        html={chord.renderedHtml}
        twoCol={controls.twoCol}
        fontSize={controls.fontSize}
      />

      {(song.tags || song.youtube_url) && (
        <Group gap="xs" mt="xs">
          <TagBadges tags={song.tags} />
          {song.youtube_url && (
            <Button component="a" href={song.youtube_url} target="_blank" rel="noopener" variant="default" size="xs"
              leftSection={<IconBrandYoutube size={16} color="var(--mantine-color-red-6)" aria-hidden />}>{t('common.youtube')}</Button>
          )}
        </Group>
      )}

      {user && song.id === songId && (isAdmin || isOwner) && (
        <SongCorrections key={`${songId}/${user.username}/${user.role}`} song={song} readOnly={readOnly}
          onApprove={async targetId => {
            if (targetId && targetId !== songId) navigate('song-view', { id: String(targetId) });
            else setSong(await getSong(songId));
          }} />
      )}

      <AddToSetlistModal
        isOpen={addToSetlistOpen}
        onClose={addToSetlist.close}
        songId={songId}
        songTitle={song?.title || ''}
        songArtist={song?.artist || ''}
        songVisibility={song?.visibility}
        targetKey={chord.targetKey}
        nashville={chord.nashville}
      />
    </div>
  );
}
