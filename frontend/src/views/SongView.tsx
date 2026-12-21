import { useLibraryRead } from '../hooks/useLibraryRead';
import { useOffline } from '../context/OfflineContext';
import { useDisclosure } from '@mantine/hooks';
import { Alert, Badge, Button, NativeSelect, Group, Box, Text, Divider } from '@mantine/core';
import { SectionTitle } from '../components/SectionTitle';
import { IconBrandYoutube, IconLock, IconPencil, IconPlus } from '@tabler/icons-react';
import { BackButton } from '../components/BackButton';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { showStatusNotification as toast } from '../lib/notifications';
import { useChordRenderer } from '../hooks/useChordRenderer';
import { useFontScale } from '../hooks/useFontScale';
import { useTwoCol } from '../hooks/useTwoCol';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { ChordSheet, fitChordSheet } from '../components/ChordSheet';
import { Toolbar } from '../components/Toolbar';
import { Loading } from '../components/Loading';
import { AddToSetlistModal } from '../components/AddToSetlistModal';
import { CorrectionReviewCard } from '../components/CorrectionReviewCard';
import { LanguageBadge } from '../components/LanguageBadge';
import type { Song, SongVersion, Correction } from '../types';
import { TagBadges } from '../components/TagBadges';
import { PageTitle } from '../components/PageTitle';
import { VISIBILITY } from '../lib/constants';
import { versionLabel } from '../lib/format';
import { errorMessage, confirmAction } from '../lib/errors';
import { ApiError } from '../lib/api';
import { usePdfExport } from '../hooks/usePdfExport';
import type { Navigate } from '../lib/routes';

interface SongViewProps {
  songId: number;
  navigate: Navigate;
}

export function SongView({ songId, navigate }: SongViewProps) {
  const apiCall = useApi();
  const { getSong, getVersions } = useLibraryRead();
  const { readOnly, state: offlineState } = useOffline();
  const revision = offlineState?.revision;
  const localRevision = offlineState?.localRevision;
  const removed = offlineState?.removedSongs?.includes(songId);
  const shownId = useRef<number | null>(null);
  const { user, isAdmin } = useAuth();
  const { t, tReplace } = useI18n();
  const [loadError, setLoadError] = useState('');
  const [song, setSong] = useState<Song | null>(null);
  const [versions, setVersions] = useState<SongVersion[]>([]);
  const [review, setReview] = useState<{ scope: string; corrections: Correction[] } | null>(null);
  const reviewScope = user && song?.id === songId && (isAdmin || user.username === song.username)
    ? `${songId}/${user.username}/${user.role}` : null;
  const corrections = review && review.scope === reviewScope ? review.corrections : [];
  const [addToSetlistOpen, addToSetlist] = useDisclosure(false);

  // A new download re-reads the same song in place; only a different song shows the loader.
  useEffect(() => {
    let active = true;
    const sameSong = shownId.current === songId;
    shownId.current = songId;
    if (removed) {
      setSong(null);
      setVersions([]);
      setLoadError('This song is unavailable in your library.');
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
  }, [songId, getSong, user, revision, localRevision, removed]);

  useEffect(() => {
    if (!song) return;
    let active = true;
    getVersions(songId)
      .then((v) => { if (active) setVersions((prev) => (v.length > 1 ? v : prev.length ? [] : prev)); })
      .catch(() => {});
    if (reviewScope) {
      apiCall<Correction[]>('GET', `/api/songs/${songId}/corrections`)
        .then((list) => { if (active) setReview({ scope: reviewScope, corrections: list }); })
        .catch(e => {
          if (active && e instanceof ApiError && [401, 403, 404].includes(e.status)) setReview(null);
        });
    }
    return () => { active = false; };
  }, [song, songId, getVersions, apiCall, reviewScope]);

  const content = song?.content || '';
  const chord = useChordRenderer(content);
  const { setTargetKey: resetChordKey, setNashville: resetChordNashville } = chord;
  const fontScale = useFontScale();
  const [temporaryFont, setTemporaryFont] = useState<number | null>(null);
  const fontSize = temporaryFont ?? fontScale.fontSize;
  const twoColState = useTwoCol();

  const saveFontSize = (size: number) => {
    setTemporaryFont(null);
    fontScale.setFontSizeTo(size);
  };

  const handleAutoFit = () => {
    const result = fitChordSheet(fontSize, twoColState.twoCol);
    if (result.needsScroll) setTemporaryFont(result.fontSize);
    else saveFontSize(result.fontSize);
    twoColState.setTwoColTo(result.twoCol);
  };

  useEffect(() => {
    setTemporaryFont(null);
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
    void exportPdf('PDF exported', async () => (await import('../lib/pdf-export')).exportSongPdf(song, {
      transpose: chord.transpose, nashville: chord.nashville, fontSize: fontScale.fontSize,
    }));
  };

  const removeCorrection = (id: number) => setReview(prev => prev && ({
    ...prev, corrections: prev.corrections.filter(c => c.id !== id),
  }));

  const approveCorrection = (id: number, targetId?: number) => confirmAction('Apply this correction to the selected arrangement?', async () => {
    await apiCall('PUT', `/api/corrections/${id}/approve`, targetId ? { target_id: targetId } : undefined);
    removeCorrection(id);
    toast('Correction approved', 'success');
    if (targetId && targetId !== songId) navigate('song-view', { id: String(targetId) });
    else setSong(await getSong(songId));
  });

  const rejectCorrection = (id: number) => confirmAction('Reject and delete this correction?', async () => {
    await apiCall('DELETE', `/api/corrections/${id}`);
    removeCorrection(id);
    toast('Correction rejected', 'success');
  });

  if (loadError) return <Alert title="Song unavailable" color="red">{loadError}<Button mt="sm" display="block" onClick={() => navigate('browse', {}, { leave: true })}>Back to songs</Button></Alert>;
  if (!song) return <Loading />;

  return (
    <div lang={song.language || undefined}>
      <Box mb="lg">
        <Group justify="space-between" mb="md">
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
                  Correction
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
          {!isOwner && song.username && <span className="song-view-by">@{song.username}</span>}
          {song.bpm && <Badge>{song.bpm} bpm</Badge>}
          {song.language && <LanguageBadge code={song.language} />}
          {isOwner && song.visibility === VISIBILITY.PRIVATE && <Badge leftSection={<IconLock size={14} aria-hidden />}>Private</Badge>}
          {versions.length > 1 && (
            <Group gap="xs" wrap="nowrap">
              <Text component="label" htmlFor="song-version" size="xs" c="dimmed" fw={600}>Version</Text>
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
        twoCol={twoColState.twoCol}
        onTwoColToggle={twoColState.toggleTwoCol}
        fontSize={fontSize}
        onFontChange={delta => saveFontSize(fontSize + delta)}
        onReset={() => {
          saveFontSize(0);
          twoColState.setTwoColTo(false);
        }}
        onPickKey={chord.pickKey}
        onAutoFit={handleAutoFit}
        onExportPdf={handleExportPdf}
        renderKey={songId}
      />

      <ChordSheet
        html={chord.renderedHtml}
        twoCol={twoColState.twoCol}
        fontSize={fontSize}
      />

      {(song.tags || song.youtube_url) && (
        <Group gap="xs" mt="xs">
          <TagBadges tags={song.tags} />
          {song.youtube_url && (
            <Button component="a" href={song.youtube_url} target="_blank" rel="noopener" variant="default" size="xs"
              leftSection={<IconBrandYoutube size={16} color="var(--mantine-color-red-6)" aria-hidden />}>YouTube</Button>
          )}
        </Group>
      )}

      {/* Corrections section */}
      {corrections.length > 0 && (
        <Box mt={32}>
          <Divider mb={16} />
          <SectionTitle>{tReplace('admin.pendingCorrections', { count: corrections.length })}</SectionTitle>
          {corrections.map((c) => (
            <CorrectionReviewCard key={c.id} correction={c} readOnly={readOnly} approve={approveCorrection} reject={rejectCorrection} />
          ))}
        </Box>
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
