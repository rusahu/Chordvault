import { renderChordPro } from '../../lib/chords';
import { renderHook } from '@testing-library/react';
import { useRenderedChords } from '../useRenderedChords';

it('renders the song in the target key with its played key', () => {
  const { result } = renderHook(() => useRenderedChords('{key: C}\n[C]Amazing [G]grace', 'D', false));
  expect(result.current).toMatchObject({ transpose: 2, currentKey: 'D', hasKey: true });
  expect(result.current.renderedHtml).toContain('>D<');
  expect(result.current.renderedHtml).toContain('>A<');
});

it('plays as written without a target key and reports a missing key directive', () => {
  const { result } = renderHook(() => useRenderedChords('[G]Amazing grace', null, false));
  expect(result.current).toMatchObject({ transpose: 0, currentKey: 'G', hasKey: false });
});

it.each([
  ['[Chorus]\n[Abm / Eb]Sing', '', false, 0],
  ['G   C\nHello world', '', false, 0],
  ['[Verse 1]\nC    G\nAmazing grace', '', false, 0],
  ['{key: Gm}\n[Gm]想你 [Bb]歌', 'Dm', true, -5],
  ['[C#]One [Bb]Two', 'D', false, 1],
  ['Just text', '', false, 0],
  ['[C]未完成 [D', '', false, 0],
] as const)('preserves raw-key and display behavior for %s', (content, currentKey, hasKey, transpose) => {
  const { result } = renderHook(() => useRenderedChords(content, 'D', false));
  expect(result.current).toMatchObject({ currentKey, hasKey, transpose });
  expect(result.current.renderedHtml).toBe(renderChordPro(content, transpose));
});
