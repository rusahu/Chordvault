import { useI18n } from '../context/I18nContext';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLibraryRead } from './useLibraryRead';
import { useSetlistEvictions } from './useSetlistEvictions';
import { showStatusNotification as toast } from '../lib/notifications';
import { errorMessage } from '../lib/errors';
import { getLocalSetlists } from '../lib/storage';
import { applyStoredOverrides, enrichLocalSetlistSongs, localSetlistToSetlist, maskRemovedSongs } from '../lib/setlists';
import type { Setlist } from '../types';
import type { Navigate } from '../lib/routes';

interface SetlistLoaderOptions {
  setlistId: number | string;
  isLocal?: boolean;
  playback?: Setlist;
  entryId?: string;
  navigate: Navigate;
}

export function useSetlistLoader({ setlistId, isLocal, playback, entryId, navigate }: SetlistLoaderOptions) {
  const { t } = useI18n();
  const { getSong, getSetlistForViewer } = useLibraryRead();
  const { revocation, removedSongs } = useSetlistEvictions(setlistId);
  const [loadError, setLoadError] = useState('');
  const [loaded, setSetlist] = useState<Setlist | null>(null);
  const [loadedAfterRemoval, setLoadedAfterRemoval] = useState('');
  const [savedTargetKeys, setSavedTargetKeys] = useState<Record<string, string | null>>({});
  const [checkedEntry, setCheckedEntry] = useState<string>();

  const accept = useCallback((sl: Setlist) => {
    const merged = applyStoredOverrides(sl.id, sl.entries);
    setSetlist({ ...sl, entries: merged.entries });
    setSavedTargetKeys(merged.targetKeys);
    setLoadedAfterRemoval(revocation);
    setLoadError('');
  }, [revocation]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (isLocal) {
        const local = getLocalSetlists().find(s => s.id === setlistId);
        if (!local) {
          toast(t('setlist.localMissing'), 'error');
          navigate('setlists', {}, { leave: true });
          return;
        }
        return localSetlistToSetlist(local, await enrichLocalSetlistSongs(local.entries, getSong));
      }
      if (!revocation && playback?.id === setlistId) return playback;
      return getSetlistForViewer(Number(setlistId), { fresh: !!revocation });
    }
    load().then(sl => { if (active && sl) accept(sl); }).catch(error => {
      if (active) setLoadError(errorMessage(error));
    });
    return () => { active = false; };
  }, [setlistId, isLocal, playback, revocation, getSong, getSetlistForViewer, navigate, accept, t]);

  // A denied owned setlist stays hidden until a fresh read authorizes a replacement.
  const visible = loadedAfterRemoval === revocation ? loaded : null;
  const setlist = useMemo(() => visible && ({
    ...visible, entries: maskRemovedSongs(visible.entries, removedSongs),
  }), [visible, removedSongs]);

  const absent = setlist && entryId && !setlist.entries.some(e => String(e.entry_id) === entryId) ? entryId : undefined;
  useEffect(() => {
    if (!absent || navigator.onLine === false) return;
    let active = true;
    getSetlistForViewer(Number(setlistId), { fresh: true }).then(sl => {
      if (active) accept(sl);
    }).catch(() => {}).finally(() => { if (active) setCheckedEntry(absent); });
    return () => { active = false; };
  }, [absent, setlistId, getSetlistForViewer, accept]);

  const missingEntry = !!absent && (checkedEntry === absent || navigator.onLine === false);

  const markSaved = useCallback((entryId: number | string, key: string | null) =>
    setSavedTargetKeys(prev => ({ ...prev, [String(entryId)]: key })), []);

  return { setlist, setSetlist, loadError, missingEntry, savedTargetKeys, markSaved };
}
