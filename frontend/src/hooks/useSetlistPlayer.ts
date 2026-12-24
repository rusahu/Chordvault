import { useOfflineActivity } from '../context/OfflineContext';
import { useState, useCallback, useRef, useLayoutEffect, useImperativeHandle, type Ref } from 'react';
import { useTimeout } from '@mantine/hooks';
import { useSetlistLoader } from './useSetlistLoader';
import { useEntryKeySave } from './useEntryKeySave';
import { setlistPlayHash, replaceHash, type Navigate, type PlaybackRouteHandler } from '../lib/routes';
import type { Setlist, SetlistEntry } from '../types';

export interface SetlistPlaybackProps {
  setlistId: number | string;
  isLocal?: boolean;
  initialIndex?: number;
  initialEntry?: string;
  playback?: Setlist;
  playbackRoute?: Ref<PlaybackRouteHandler>;
  navigate: Navigate;
}

export function useSetlistPlayer({
  setlistId,
  isLocal,
  initialIndex, initialEntry, playback, playbackRoute,
  navigate,
  onNavigate,
}: SetlistPlaybackProps & { onNavigate?: () => void }) {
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

  const pendingIndex = useRef<number | null>(null);
  const goTo = useCallback((newIdx: number, requestedEntry?: string) => {
    // Validate positional links only once the order is known. A newer entry link supersedes them.
    pendingIndex.current = !setlist && !requestedEntry ? newIdx : null;
    if (pendingIndex.current !== null) return;
    // An entry link takes priority over its position, even if the loader needs a fresh copy.
    if (requestedEntry ? requestedEntry === selection.entry : newIdx === index) return;
    if (!requestedEntry && setlist && !setlist.entries[newIdx]) {
      if (!setlist.isLocal) replaceHash(setlistPlayHash(setlistId, index, entry?.entry_id), history.state);
      return;
    }

    const server = setlist && !setlist.isLocal;
    const entryId = requestedEntry ?? (server ? String(setlist.entries[newIdx].entry_id) : undefined);
    setSelection({ index: newIdx, entry: entryId });
    onNavigate?.();
    if (server && !requestedEntry) replaceHash(setlistPlayHash(setlistId, newIdx, entryId), history.state);
    clearScroll();
    startScroll();
  }, [setlist, onNavigate, setlistId, index, selection.entry, entry?.entry_id, clearScroll, startScroll]);

  useLayoutEffect(() => {
    if (setlist && pendingIndex.current !== null) goTo(pendingIndex.current);
  }, [setlist, goTo]);

  const blockHash = useRef<() => boolean>(null);
  useImperativeHandle(playbackRoute, () => ({ view, params }) => {
    if (blockHash.current?.()) return true;
    if (view !== 'setlist-play' || params.id !== String(setlistId)) return false;
    goTo(Number(params.index ?? 0), params.entry);
    return true;
  }, [setlistId, goTo]);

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

  return { blockHash, loadError, missingEntry, setlist, entry, index, total, goTo, prev, next, exit, updateEntry, isModified, saveOnline, saveLocal };
}
