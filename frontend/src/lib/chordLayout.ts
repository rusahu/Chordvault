import { findClusterBreak } from '@codemirror/state';
import { chordTokens, lineRanges, type ChordToken } from './chordTokens';

interface LyricSegment {
  chord: ChordToken | null;
  text: string;
  /** Document offset of the segment's first lyric character. */
  from: number;
}

export type LayoutLine =
  | { kind: 'lyrics'; from: number; to: number; segments: LyricSegment[]; words: WordPiece[][] }
  | { kind: 'other'; from: number; text: string };

const isOther = (text: string) => !text.trim() || /^\s*[{#]/.test(text);

function segments(text: string, from: number): LyricSegment[] {
  const tokens = chordTokens(text, from);
  const firstChord = tokens[0]?.from ?? from + text.length;
  const out: LyricSegment[] = firstChord > from ? [{ chord: null, text: text.slice(0, firstChord - from), from }] : [];
  tokens.forEach((token, i) => {
    const end = tokens[i + 1]?.from ?? from + text.length;
    out.push({ chord: token, text: text.slice(token.to - from, end - from), from: token.to });
  });
  return out;
}

/** The song as chords over lyrics, keeping every document offset so a tap maps back to the source. */
export function chordLayout(text: string): LayoutLine[] {
  return lineRanges(text).map(({ text: line, from }) => {
    if (isOther(line)) return { kind: 'other', from, text: line };
    const parts = segments(line, from);
    return { kind: 'lyrics', from, to: from + line.length, segments: parts, words: lineWords(parts) };
  });
}

interface WordPiece {
  chord: ChordToken | null;
  from: number;
  letters: { text: string; from: number }[];
}

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** Keep mid-word chords together, but allow breaks around spaces and each CJK character. */
function lineWords(segments: LyricSegment[]): WordPiece[][] {
  const words: WordPiece[][] = [];
  let word: WordPiece[] = [];
  const flush = () => { if (word.length) words.push(word); word = []; };
  for (const { chord, text, from } of segments) {
    if (!text) word.push({ chord, from, letters: [] });
    let piece: WordPiece | undefined;
    let previousKind = '';
    for (let i = 0; i < text.length;) {
      // Find the editor's character boundary before deciding where the word can wrap.
      const end = findClusterBreak(text, i);
      const letter = text.slice(i, end);
      const kind = CJK.test(letter) ? 'cjk' : /\s/.test(letter) ? 'space' : 'word';
      if (!piece || kind === 'cjk' || kind !== previousKind) {
        piece = { chord: i === 0 ? chord : null, from: from + i, letters: [] };
        if (kind === 'word') word.push(piece);
        else { flush(); words.push([piece]); }
      }
      piece.letters.push({ text: letter, from: from + i });
      previousKind = kind;
      i = end;
    }
  }
  flush();
  return words;
}
