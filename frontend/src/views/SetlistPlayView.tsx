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
import { useFontScale } from '../hooks/useFontScale';
import { useTwoCol } from '../hooks/useTwoCol';
import { ChordSheet, fitChordSheet } from '../components/ChordSheet';
import type { ToolbarProps } from '../components/Toolbar';
import { usePlaybackLayout } from '../hooks/usePlaybackLayout';
import { PlaybackTopBar } from '../components/PlaybackTopBar';
import { PlaybackDock, type PlaybackNav } from '../components/PlaybackDock';
import { PlaybackMoreMenu } from '../components/PlaybackMoreMenu';
import { SettingsPanel } from '../components/SettingsPanel';
import { EmptyState } from '../components/EmptyState';
import { SetlistEntryEditor } from '../components/SetlistEntryEditor';
import { Loading } from '../components/Loading';
import { clampFontSize } from '../lib/displayPreferences';
import { useRenderedChords } from '../hooks/useRenderedChords';
import { useSetlistPreferences } from '../hooks/useSetlistPreferences';
import { stepKey } from '../lib/keys';
import { entryContent } from '../lib/setlistKeys';
import { songEditFromSetlist } from '../lib/songEditRoute';
import { usePdfExport } from '../hooks/usePdfExport';
import type { Setlist } from '../types';
import type { Navigate } from '../lib/routes';

interface SetlistPlayViewProps {
  blockHash?: Ref<() => boolean>;
  setlistId: number | string;
  isLocal?: boolean;
  initialIndex?: number;
  initialEntry?: string;
  playback?: Setlist;
  navigate: Navigate;
}

export function SetlistPlayView({ blockHash, setlistId, isLocal: _isLocal, initialIndex, initialEntry, playback, navigate }: SetlistPlayViewProps) {
  const { t } = useI18n();

  const { readOnly } = useOffline();
  const [editing, setEditing] = useState(false);

  const editor = useRef<RequestLeave>(null);
  const leave = useCallback((proceed: () => void) => {
    if (editor.current) editor.current(proceed);
    else proceed();
  }, []);
  const cancelEdit = useCallback(() => leave(() => setEditing(false)), [leave]);

  // Global setlist settings
  const [slNashville, setSlNashville] = useState(false);
  const [slHideYt, setSlHideYt] = useState(false);
  const fontScale = useFontScale();
  const twoColState = useTwoCol();
  const layout = usePlaybackLayout();

  const { loadError, missingEntry, setlist, entry, index, total, prev, next, exit, updateEntry, isModified, saveOnline, saveLocal } = useSetlistPlayer({
    setlistId,
    isLocal: _isLocal,
    initialIndex, initialEntry, playback,
    navigate,
    onNavigate: () => {
      setEditing(false);
    },
  });

  const content = entry ? entryContent(entry) : '';

  const { user } = useAuth();
  const isOwner = setlist?.user_id && user && setlist.user_id === user.id;
  const [keepScreenOn, setKeepScreenOn] = useLocalStorage({ key: 'cv_keep_screen_on', defaultValue: true, getInitialValueInEffect: false });
  const wakeLock = useWakeLock(keepScreenOn && !!setlist);

  // Effective values for current entry
  const globalPrefs = useMemo(() => ({
    nashville: slNashville,
    twoCol: twoColState.twoCol,
    fontSize: fontScale.fontSize,
    hideYt: slHideYt,
  }), [slNashville, twoColState.twoCol, fontScale.fontSize, slHideYt]);

  const effectivePrefs = useSetlistPreferences(entry, globalPrefs);
  const effNum = effectivePrefs.nashville;
  const effTwoCol = effectivePrefs.twoCol;
  const effFont = effectivePrefs.fontSize;
  const hideYt = effectivePrefs.hideYt;
  const { renderedHtml, currentKey: keyDisplay, sourceKey, hasKey } = useRenderedChords(content, entry?.target_key, !!effNum);

  // Key stepping
  const stepEntryKey = useCallback((direction: 1 | -1) => {
    if (!entry) return;
    const current = entry.target_key || sourceKey;
    if (!current) return;
    updateEntry({ target_key: stepKey(current, direction) });
  }, [entry, sourceKey, updateEntry]);

  // Per-song overrides
  const toggleEntryNum = useCallback((checked: boolean) => {
    if (!entry) return;
    const globalVal = slNashville;
    updateEntry({
      _num: (checked === !!globalVal) ? null : (checked ? 1 : 0),
    });
  }, [entry, slNashville, updateEntry]);

  const toggleEntryTwoCol = useCallback(() => {
    if (!entry) return;
    const nextVal = !effTwoCol;
    updateEntry({ _twoCol: nextVal === (!!twoColState.twoCol) ? null : nextVal });
  }, [entry, effTwoCol, twoColState.twoCol, updateEntry]);

  const changeEntryFont = useCallback((delta: number) => {
    if (!entry) return;
    const nextVal = clampFontSize(effFont + delta);
    updateEntry({ _font: nextVal === fontScale.fontSize ? null : nextVal });
  }, [entry, effFont, fontScale.fontSize, updateEntry]);

  // Key picker
  const pickKey = useCallback((targetKey: string) => {
    if (!entry) return;
    updateEntry({ target_key: targetKey });
  }, [entry, updateEntry]);

  // Inline editor
  const openEditor = useCallback(() => {
    if (readOnly || !entry || entry.is_private_placeholder || setlist?.isLocal) return;
    setEditing(true);
  }, [entry, setlist, readOnly]);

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
    'n': () => { if (entry) toggleEntryNum(!effNum); },
    'N': () => { if (entry) toggleEntryNum(!effNum); },
    'e': (e: KeyboardEvent) => { e.preventDefault(); openEditor(); },
    'E': (e: KeyboardEvent) => { e.preventDefault(); openEditor(); },
    'Escape': () => { if (editing) cancelEdit(); else exit(); },
  }), [onPrev, onNext, cancelEdit, stepEntryKey, entry, effNum, toggleEntryNum, openEditor, editing, exit]);

  useKeyboardShortcuts(shortcuts, !!setlist);

  const resetFont = () => {
    fontScale.resetFontSize();
    if (entry) updateEntry({ _font: null });
  };

  const exportPdf = usePdfExport();
  const handleExportAllPdf = () => {
    if (!setlist) return;
    void exportPdf('Setlist PDF exported', async () => (await import('../lib/pdf-export')).exportSetlistPdf(setlist, {
      nashville: slNashville, fontSize: fontScale.fontSize,
    }));
  };

  const doFit = () => {
    const result = fitChordSheet(effFont, effTwoCol);
    updateEntry({
      _font: result.fontSize === fontScale.fontSize ? null : result.fontSize,
      _twoCol: result.twoCol === !!twoColState.twoCol ? null : result.twoCol
    });
  };

  if (loadError) return <Alert title="Setlist unavailable" color="red">{loadError}<Button mt="sm" display="block" onClick={() => navigate('setlists')}>Back to setlists</Button></Alert>;
  if (missingEntry) return <Alert title="Entry unavailable">This entry is unavailable in this setlist.
    <Button mt="sm" display="block" onClick={exit}>Back to setlist</Button>
  </Alert>;
  if (!setlist || (index === -1 && !entry)) return <Loading />;
  if (!entry) return <EmptyState text={t('setlist.noSongsYet')} />;

  const resetEntryLayout = () => { if (entry) updateEntry({ _font: null, _twoCol: null }); };
  const canReset = entry._font != null || entry._twoCol != null;
  const toolbar: ToolbarProps = {
    currentKey: keyDisplay,
    nashville: !!effNum,
    nashvilleDisabled: !hasKey,
    onNashvilleChange: toggleEntryNum,
    twoCol: !!effTwoCol,
    onTwoColToggle: toggleEntryTwoCol,
    fontSize: effFont || 0,
    onFontChange: changeEntryFont,
    onReset: resetEntryLayout,
    onPickKey: pickKey,
    onAutoFit: doFit,
    onSaveOnline: !readOnly && isOwner ? saveOnline : undefined,
    onSaveLocal: readOnly ? undefined : saveLocal,
    onExportPdf: handleExportAllPdf,
    settingsPanel: (
      <SettingsPanel
        nashville={slNashville}
        onNashvilleChange={setSlNashville}
        hideYt={slHideYt}
        onHideYtChange={setSlHideYt}
        twoCol={twoColState.twoCol}
        onTwoColChange={twoColState.setTwoColTo}
        fontSize={fontScale.fontSize}
        onFontChange={fontScale.changeFontSize}
        onFontReset={resetFont}
        keepScreenOn={wakeLock.supported ? keepScreenOn : undefined}
        onKeepScreenOnChange={wakeLock.supported ? setKeepScreenOn : undefined}
      />
    ),
    isModified,
    renderKey: index,
    overrides: { num: entry._num != null, twoCol: entry._twoCol != null, font: entry._font != null },
    canReset,
  };
  const editSong = user && !readOnly && !entry.is_private_placeholder
    ? () => leave(() => navigate('song-edit', songEditFromSetlist(entry.song_id, 'setlist-play', setlistId, index, setlist.isLocal ? undefined : entry.entry_id)))
    : undefined;
  const nav: PlaybackNav = { onPrev, onNext, hasPrev: index > 0, hasNext: index < total - 1 };
  const more = (
    <PlaybackMoreMenu nashville={!!effNum} nashvilleDisabled={toolbar.nashvilleDisabled} onNashvilleChange={toggleEntryNum}
      onExportPdf={handleExportAllPdf} onReset={resetEntryLayout} canReset={canReset}
      bpm={entry.bpm} youtubeUrl={hideYt ? null : entry.youtube_url} onEdit={editSong} />
  );

  return (
    <div ref={swipeRef} className={`setlist-play-container${layout === 'desktop' ? '' : ' has-dock'}`}>
      <PlaybackTopBar layout={layout} title={entry.title} position={`${index + 1} of ${total}, ${setlist.name}`}
        nav={nav} onExit={() => leave(exit)} toolbar={toolbar} more={more}
        bpm={entry.bpm} youtubeUrl={hideYt ? null : entry.youtube_url} onEdit={editSong} />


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
              twoCol={!!effTwoCol}
              fontSize={effFont || 0}
            />
          )}
        </>
      )}
      {layout !== 'desktop' && <PlaybackDock layout={layout} nav={nav} toolbar={toolbar} />}
    </div>
  );
}
