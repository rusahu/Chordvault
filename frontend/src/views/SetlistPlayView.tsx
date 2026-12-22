import { Alert, Button, Box, Text } from '@mantine/core';
import { IconLock } from '@tabler/icons-react';
import { useOffline } from '../context/OfflineContext';
import type { RequestLeave } from '../hooks/useSetlistDraftGuard';
import { useState, useCallback, useMemo, useRef, type Ref } from 'react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useSwipe } from '../hooks/useSwipe';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useLocalStorage } from '@mantine/hooks';
import { useWakeLock } from '../hooks/useWakeLock';
import { useSetlistPlayer } from '../hooks/useSetlistPlayer';
import { ChordSheet } from '../components/ChordSheet';
import type { ToolbarProps } from '../components/Toolbar';
import { usePlaybackLayout } from '../hooks/usePlaybackLayout';
import { PlaybackTopBar } from '../components/PlaybackTopBar';
import { PlaybackDock, type PlaybackNav } from '../components/PlaybackDock';
import { PlaybackMoreMenu } from '../components/PlaybackMoreMenu';
import { SettingsPanel } from '../components/SettingsPanel';
import { EmptyState } from '../components/EmptyState';
import { SetlistEntryEditor } from '../components/SetlistEntryEditor';
import { Loading } from '../components/Loading';
import { useRenderedChords } from '../hooks/useRenderedChords';
import { useSetlistDisplay } from '../hooks/useDisplayPreferences';
import { stepKey } from '../lib/keys';
import { entryContent } from '../lib/setlistKeys';
import { songEditFromSetlist } from '../lib/songEditRoute';
import { usePdfExport } from '../hooks/usePdfExport';
import type { Setlist } from '../types';
import type { Navigate, PlaybackRouteHandler } from '../lib/routes';

interface SetlistPlayViewProps {
  playbackRoute?: Ref<PlaybackRouteHandler>;
  setlistId: number | string;
  isLocal?: boolean;
  initialIndex?: number;
  initialEntry?: string;
  playback?: Setlist;
  navigate: Navigate;
}

export function SetlistPlayView({ playbackRoute, setlistId, isLocal: _isLocal, initialIndex, initialEntry, playback, navigate }: SetlistPlayViewProps) {
  const { t } = useI18n();

  const { readOnly } = useOffline();
  const [editing, setEditing] = useState(false);

  const editor = useRef<RequestLeave>(null);
  const leave = useCallback((proceed: () => void) => {
    if (editor.current) editor.current(proceed);
    else proceed();
  }, []);
  const cancelEdit = useCallback(() => leave(() => setEditing(false)), [leave]);

  const layout = usePlaybackLayout();

  const { blockHash, loadError, missingEntry, setlist, entry, index, total, prev, next, exit, updateEntry, isModified, saveOnline, saveLocal } = useSetlistPlayer({
    setlistId,
    isLocal: _isLocal,
    initialIndex, initialEntry, playback, playbackRoute,
    navigate,
    onNavigate: () => {
      setEditing(false);
    },
  });

  const content = entry ? entryContent(entry) : '';

  const { user } = useAuth();
  const isOwner = !!user && setlist?.user_id === user.id;
  const canEditSong = !!user && !readOnly && !!entry && !entry.is_private_placeholder;
  const canEditEntry = canEditSong && isOwner && !setlist?.isLocal && !!entry.entry_id && !loadError && !missingEntry;
  const [keepScreenOn, setKeepScreenOn] = useLocalStorage({ key: 'cv_keep_screen_on', defaultValue: true, getInitialValueInEffect: false });
  const wakeLock = useWakeLock(keepScreenOn && !!setlist);

  const { controls, settings, hideYt } = useSetlistDisplay(entry, updateEntry);
  const { nashville, onNashvilleChange } = controls;
  const { renderedHtml, currentKey: keyDisplay, sourceKey, hasKey } = useRenderedChords(content, entry?.target_key, nashville);

  // Key stepping
  const stepEntryKey = useCallback((direction: 1 | -1) => {
    if (!entry) return;
    const current = entry.target_key || sourceKey;
    if (!current) return;
    updateEntry({ target_key: stepKey(current, direction) });
  }, [entry, sourceKey, updateEntry]);

  // Key picker
  const pickKey = useCallback((targetKey: string) => {
    if (!entry) return;
    updateEntry({ target_key: targetKey });
  }, [entry, updateEntry]);

  // Inline editor
  const openEditor = useCallback(() => {
    if (canEditEntry) setEditing(true);
  }, [canEditEntry]);

  const onPrev = useCallback(() => { if (index > 0) leave(prev); }, [index, leave, prev]);
  const onNext = useCallback(() => { if (index < total - 1) leave(next); }, [index, total, leave, next]);

  // Swipe
  const swipeRef = useSwipe({ onNext, onPrev, enabled: !editing && !!setlist });

  // Keyboard shortcuts
  const shortcuts = useMemo(() => ({
    'ArrowLeft': (e: KeyboardEvent) => { e.preventDefault(); onPrev(); },
    'ArrowRight': (e: KeyboardEvent) => { e.preventDefault(); onNext(); },
    'ArrowUp': (e: KeyboardEvent) => { e.preventDefault(); stepEntryKey(1); },
    'ArrowDown': (e: KeyboardEvent) => { e.preventDefault(); stepEntryKey(-1); },
    'n': () => { if (entry) onNashvilleChange(!nashville); },
    'N': () => { if (entry) onNashvilleChange(!nashville); },
    'e': (e: KeyboardEvent) => { e.preventDefault(); openEditor(); },
    'E': (e: KeyboardEvent) => { e.preventDefault(); openEditor(); },
    'Escape': () => { if (editing) cancelEdit(); else exit(); },
  }), [onPrev, onNext, cancelEdit, stepEntryKey, entry, nashville, onNashvilleChange, openEditor, editing, exit]);

  useKeyboardShortcuts(shortcuts, !!setlist);

  const exportPdf = usePdfExport();
  const handleExportAllPdf = () => {
    if (!setlist) return;
    void exportPdf('Setlist PDF exported', async () => (await import('../lib/pdf-export')).exportSetlistPdf(setlist, {
      nashville: settings.nashville, fontSize: settings.fontSize,
    }));
  };

  if (loadError) return <Alert title="Setlist unavailable" color="red">{loadError}<Button mt="sm" display="block" onClick={() => navigate('setlists')}>Back to setlists</Button></Alert>;
  if (missingEntry) return <Alert title="Entry unavailable">This entry is unavailable in this setlist.
    <Button mt="sm" display="block" onClick={exit}>Back to setlist</Button>
  </Alert>;
  if (!setlist || (index === -1 && !entry)) return <Loading />;
  if (!entry) return <EmptyState text={t('setlist.noSongsYet')} />;

  const toolbar: ToolbarProps = {
    ...controls,
    currentKey: keyDisplay,
    nashvilleDisabled: !hasKey,
    onPickKey: pickKey,
    onSaveOnline: !readOnly && isOwner ? saveOnline : undefined,
    onSaveLocal: readOnly ? undefined : saveLocal,
    onExportPdf: handleExportAllPdf,
    settingsPanel: (
      <SettingsPanel
        {...settings}
        keepScreenOn={wakeLock.supported ? keepScreenOn : undefined}
        onKeepScreenOnChange={wakeLock.supported ? setKeepScreenOn : undefined}
      />
    ),
    isModified,
    renderKey: index,
  };
  const editSong = canEditSong
    ? () => leave(() => navigate('song-edit', songEditFromSetlist(entry.song_id, 'setlist-play', setlistId, index, setlist.isLocal ? undefined : entry.entry_id)))
    : undefined;
  const editActions = { onEdit: editSong, onEditEntry: canEditEntry ? openEditor : undefined };
  const nav: PlaybackNav = { onPrev, onNext, hasPrev: index > 0, hasNext: index < total - 1 };
  const more = (
    <PlaybackMoreMenu nashville={nashville} nashvilleDisabled={toolbar.nashvilleDisabled} onNashvilleChange={onNashvilleChange}
      onExportPdf={handleExportAllPdf} onReset={controls.onReset} canReset={controls.canReset}
      bpm={entry.bpm} youtubeUrl={hideYt ? null : entry.youtube_url} {...editActions} />
  );

  return (
    <div ref={swipeRef} className={`setlist-play-container${layout === 'desktop' ? '' : ' has-dock'}`}>
      <PlaybackTopBar layout={layout} title={entry.title} position={`${index + 1} of ${total}, ${setlist.name}`}
        nav={nav} onExit={() => leave(exit)} toolbar={toolbar} more={more}
        bpm={entry.bpm} youtubeUrl={hideYt ? null : entry.youtube_url} {...editActions} />


      {editing && !entry.is_private_placeholder ? (
        <SetlistEntryEditor key={entry.entry_id} ref={editor} blockHash={blockHash} setlistId={setlist.id} entry={entry}
          onSaved={(saved) => { updateEntry({ content_override: saved }); setEditing(false); }}
          onCancel={cancelEdit} />
      ) : (
        <>
          {entry?.is_private_placeholder ? (
            <Box mt={40}>
              <EmptyState icon={<IconLock size={56} aria-hidden />} text={entry.not_downloaded ? "This song is not downloaded. Connect and refresh your library." : <>This song is private<Text span display="block" size="sm" mt="xs">The song owner has marked it as private.</Text></>} />
            </Box>
          ) : (
            <ChordSheet
              html={renderedHtml}
              twoCol={controls.twoCol}
              fontSize={controls.fontSize}
            />
          )}
        </>
      )}
      {layout !== 'desktop' && <PlaybackDock layout={layout} nav={nav} toolbar={toolbar} />}
    </div>
  );
}
