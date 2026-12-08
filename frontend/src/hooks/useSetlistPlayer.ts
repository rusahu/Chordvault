import { useOfflineActivity } from '../context/OfflineContext';
import { useState, useCallback } from 'react';
import { useTimeout, useWindowEvent } from '@mantine/hooks';
import { useSetlistLoader } from './useSetlistLoader';
import { useEntryKeySave } from './useEntryKeySave';
import { setlistPlayHash, parsePlayHash, replaceHash, type Navigate } from '../lib/routes';
import type { Setlist, SetlistEntry } from '../types';

interface UseSetlistPlayerOptions {
  setlistId: number | string;
  isLocal?: boolean;
  initialIndex?: number;
  initialEntry?: string;
  playback?: Setlist;
  navigate: Navigate;
  onNavigate?: () => void;
}

export function useSetlistPlayer({
  setlistId,
  isLocal,
  initialIndex, initialEntry, playback,
  navigate,
  onNavigate,
}: UseSetlistPlayerOptions) {
  useOfflineActivity(true);
  const [selection, setSelection] = useState({ index: initialIndex ?? 0, entry: initialEntry });
  const { setlist, setSetlist, loadError, missingEntry, savedTargetKeys, markSaved } =
    useSetlistLoader({ setlistId, isLocal, playback, entryId: selection.entry, navigate });
  const index = selection.entry && setlist
    ? setlist.entries.findIndex(e => String(e.entry_id) === selection.entry)
    : selection.index;
  const entry: SetlistEntry | null = setlist?.entries[index] || null;
  const total = setlist?.entries.length || 0;
  const { isModified, saveOnline, saveLocal } = useEntryKeySave({ setlist, entry, savedTargetKeys, markSaved });

  // Scroll once React has rendered the new song; cleared on unmount.
  const { clear: clearScroll, start: startScroll } = useTimeout(() => {
    window.scrollTo(0, 0);
    document.querySelector('.chord-sheet-wrap')?.scrollTo(0, 0);
  }, 40);

  const goTo = useCallback((newIdx: number) => {
    if (!setlist) return;

    if (newIdx < 0 || newIdx >= setlist.entries.length) {
      // Revert URL to current valid index
      if (!setlist.isLocal) replaceHash(setlistPlayHash(setlistId, index, entry?.entry_id));
      return;
    }

    const entryId = setlist.isLocal ? undefined : String(setlist.entries[newIdx].entry_id);
    setSelection({ index: newIdx, entry: entryId });
    onNavigate?.();

    if (!setlist.isLocal) replaceHash(setlistPlayHash(setlistId, newIdx, entryId));
    clearScroll();
    startScroll();
  }, [setlist, onNavigate, setlistId, index, entry?.entry_id, clearScroll, startScroll]);

  useWindowEvent('hashchange', () => {
    const play = parsePlayHash(location.hash);
    if (!play || play.id !== String(setlistId)) return;
    if (play.entry) {
      if (play.entry !== selection.entry) {
        setSelection({ index: play.index, entry: play.entry });
        onNavigate?.();
      }
    } else if (play.index !== index) goTo(play.index);
  });

  const prev = useCallback(() => goTo(index - 1), [goTo, index]);
  const next = useCallback(() => goTo(index + 1), [goTo, index]);

  const updateEntry = useCallback((updates: Partial<SetlistEntry>) => {
    setSetlist((prev) => {
      if (!prev) return null;
      const newEntries = [...prev.entries];
      newEntries[index] = { ...newEntries[index], ...updates };
      return { ...prev, entries: newEntries };
    });
  }, [index, setSetlist]);

  const exit = useCallback(() => {
    if (setlist) { navigate('setlist-edit', { id: String(setlist.id) }); }
  }, [setlist, navigate]);

  return { loadError, missingEntry, setlist, entry, index, total, goTo, prev, next, exit, updateEntry, isModified, saveOnline, saveLocal };
}
