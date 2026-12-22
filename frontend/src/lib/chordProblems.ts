import { chordTokens, lineRanges, readChordName } from './chordTokens';
import { detectFormat } from './chords';

export type ChordProblemCode = 'unclosed' | 'missingOpen' | 'unknown' | 'unmatchedStart' | 'unmatchedEnd';

export interface ChordProblem {
  from: number;
  to: number;
  code: ChordProblemCode;
  /** The chord name, or the section name for unmatched sections. */
  name?: string;
}

const SHORT_SECTIONS: Record<string, string> = { c: 'chorus', v: 'verse', b: 'bridge', t: 'tab' };
const SECTION = /^\{(?:(start_of_|end_of_)(\w+)|(so|eo)([cvbt]))\b[^}]*\}/;
const SKIPPED_FORMATS = ['Ultimate Guitar', 'Chords over lyrics'];

// ChordSheetJS also accepts lyrics like "Grace" as chords. Be conservative outside brackets.
const BARE_CHORD = /^[A-G][#b]?(?:m|maj|min|sus|dim|aug|add|M)?\d*(?:\/[A-G][#b]?)?$/;

function bracketProblems(line: string, from: number): ChordProblem[] {
  const problems: ChordProblem[] = [];
  let open: number | null = null;
  let word = 0;
  const metadata = /^\s*[{#]/.test(line);
  // Index loop, not [...line]: offsets are UTF-16 positions, and an emoji is two of them.
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '[') {
      if (open !== null) problems.push({ from: from + open, to: from + i, code: 'unclosed' });
      open = i;
    } else if (line[i] === ']') {
      if (open === null && !metadata) {
        const name = line.slice(word, i);
        if (BARE_CHORD.test(name)) problems.push({ from: from + word, to: from + i + 1, code: 'missingOpen', name });
      }
      open = null;
      word = i + 1;
    } else if (/\s/.test(line[i])) word = i + 1;
  }
  if (open !== null) problems.push({ from: from + open, to: from + line.length, code: 'unclosed' });
  return problems;
}

function chordNameProblems(line: string, from: number): ChordProblem[] {
  return chordTokens(line, from)
    .filter(({ name }) => {
      const { notation, chord } = readChordName(name);
      return !notation && !chord;
    })
    .map((t) => ({ from: t.from, to: t.to, code: 'unknown', name: t.name }));
}

function sectionProblems(lines: { text: string; from: number }[]): ChordProblem[] {
  const problems: ChordProblem[] = [];
  const open: ChordProblem[] = [];
  for (const { text, from } of lines) {
    const m = SECTION.exec(text.trim());
    if (!m) continue;
    const start = m[1] === 'start_of_' || m[3] === 'so';
    const name = m[2] ?? SHORT_SECTIONS[m[4]];
    const offset = from + text.indexOf('{');
    const at = { from: offset, to: offset + m[0].length, name };
    if (start) open.push({ ...at, code: 'unmatchedStart' });
    else if (open[open.length - 1]?.name === name) open.pop();
    else problems.push({ ...at, code: 'unmatchedEnd' });
  }
  return [...problems, ...open];
}

/** Mistakes worth flagging in a ChordPro sheet: unclosed brackets, chords nobody can read, unmatched sections. */
export function chordProblems(text: string): ChordProblem[] {
  const lines = lineRanges(text);
  const brackets = lines.flatMap(({ text, from }) => bracketProblems(text, from));
  // A lone G]Amazing can fool format detection into choosing chords over lyrics.
  if (SKIPPED_FORMATS.includes(detectFormat(text) ?? '')) {
    return brackets.filter(p => p.code === 'missingOpen' && /\S/.test(text.charAt(p.to)));
  }
  return [
    ...brackets,
    ...lines.flatMap(({ text, from }) => chordNameProblems(text, from)),
    ...sectionProblems(lines),
  ].sort((a, b) => a.from - b.from);
}

type TReplace = (key: string, replacements: Record<string, string | number>) => string;

export function describeProblem(problem: ChordProblem, tReplace: TReplace): string {
  const name = { name: problem.name ?? '' };
  switch (problem.code) {
    case 'unclosed': return tReplace('chordProblem.unclosed', name);
    case 'missingOpen': return tReplace('chordProblem.missingOpen', name);
    case 'unknown': return tReplace('chordProblem.unknown', name);
    case 'unmatchedStart': return tReplace('chordProblem.unmatchedStart', name);
    case 'unmatchedEnd': return tReplace('chordProblem.unmatchedEnd', name);
  }
}
