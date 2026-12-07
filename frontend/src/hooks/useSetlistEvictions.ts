import { useState } from 'react';
import { useOffline } from '../context/OfflineContext';

// Disabling the download clears its markers, but cannot reauthorize an open chart.
export function useSetlistEvictions(setlistId: string | number) {
  const { state } = useOffline();
  const [revoked, setRevoked] = useState(false);
  const [publicDenial, setPublicDenial] = useState('');
  const revision = state?.publicSetlistDenials?.[String(setlistId)]?.revision;
  const currentDenial = revision ? `${state?.epoch}:${revision}` : '';
  if (currentDenial && currentDenial !== publicDenial) setPublicDenial(currentDenial);
  const [removedSongs, setRemovedSongs] = useState(() => new Set<number>());
  if (!revoked && state?.removedSetlists?.includes(Number(setlistId))) setRevoked(true);
  if (state?.removedSongs?.some(id => !removedSongs.has(id))) {
    setRemovedSongs(new Set([...removedSongs, ...state.removedSongs]));
  }
  return { revocation: revoked || publicDenial ? `${revoked}:${publicDenial}` : '', removedSongs };
}
