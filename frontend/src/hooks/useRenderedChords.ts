import { useMemo } from 'react';
import { parseChart, playInKey, renderSong, transposeSong } from '../lib/chords';

/** A song rendered in `targetKey` (as written when null): the HTML, the key it plays in, and whether it declares a key. */
export function useRenderedChords(content: string, targetKey: string | null | undefined, nashville: boolean) {
  const { song, source } = useMemo(() => parseChart(content), [content]);
  const { played, transpose, currentKey, sourceKey, hasKey } = useMemo(() => playInKey(source, targetKey), [source, targetKey]);
  const renderedHtml = useMemo(() => renderSong(content, song === source ? played : transposeSong(song, transpose), nashville),
    [content, song, source, played, transpose, nashville]);
  return { transpose, renderedHtml, currentKey, sourceKey, hasKey };
}
