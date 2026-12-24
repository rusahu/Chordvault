import * as ChordSheetJS from 'chordsheetjs';
import { escHtml } from './util';
import { ResponsiveHtmlFormatter } from './ResponsiveHtmlFormatter';
import { normalizeKey, normalizeChord, getTransposeDelta } from './keys';
import { CHORD_TOKEN, cleanChordName, SECTION_LABEL_RE } from './chordTokens';
import type { Song } from '../types';
import { extractDirective, SONG_FIELDS } from '../../../shared/chordpro.mjs';

// preserveWhitespace is only an option on UltimateGuitarParser; the other two take
// no constructor arguments and accept their options on parse() instead.
const PARSERS = [
  { make: () => new ChordSheetJS.ChordProParser(), format: 'ChordPro' },
  { make: () => new ChordSheetJS.UltimateGuitarParser({ preserveWhitespace: false }), format: 'Ultimate Guitar' },
  { make: () => new ChordSheetJS.ChordsOverWordsParser(), format: 'Chords over lyrics' },
] as const;


const DIRECTIVE_RE = /^\{([a-z_]+):\s*([^}]*)\}$/i;
const DIRECTIVE_LINE_RE = /^\{[a-z_]+:.*\}$/i;
const { title, artist, key, bpm, youtubeUrl, tags, language } = SONG_FIELDS;
const DIRECTIVE_ORDER = [title.directive, artist.directive, key.directive, bpm.directive, 'capo',
  youtubeUrl.directive, tags.directive, language.directive];

const editableFields = Object.values(SONG_FIELDS).filter(field => field.column !== 'key');
type LegacySong = Pick<Song, 'content' | typeof editableFields[number]['column']>;

export function initialSongContent(song: LegacySong): string {
  // CodeMirror normalizes line endings. Use the same text for the clean baseline.
  let content = song.content.replace(/\r\n?/g, '\n');
  for (const { column, directive } of editableFields) {
    const value = song[column];
    if (value && !extractDirective(content, directive)) content = updateDirective(content, directive, String(value));
  }
  return content;
}

export { extractDirective };

export function updateDirective(content: string, name: string, value: string | null): string {
  const re = new RegExp(`^[ \\t]*\\{${name}:.*\\}[ \\t]*$`, 'im');
  if (!value || !value.trim()) {
    // Remove directive line (and trailing newline if present)
    return content.replace(new RegExp(`^[ \\t]*\\{${name}:.*\\}[ \\t]*\\n?`, 'im'), '');
  }
  const newLine = `{${name}: ${value.trim()}}`;
  if (re.test(content)) {
    return content.replace(re, newLine);
  }
  // Insert at correct position among directives at top of file
  const lines = content.split('\n');
  const targetIdx = DIRECTIVE_ORDER.indexOf(name);
  let insertAt = 0;
  for (let i = 0; i < lines.length; i++) {
    const dm = lines[i].match(DIRECTIVE_RE);
    if (dm) {
      const existingIdx = DIRECTIVE_ORDER.indexOf(dm[1].toLowerCase());
      if (existingIdx < targetIdx || (existingIdx === -1 && targetIdx === -1)) {
        insertAt = i + 1;
      }
    } else if (DIRECTIVE_LINE_RE.test(lines[i])) {
      insertAt = i + 1;
    } else {
      break;
    }
  }
  lines.splice(insertAt, 0, newLine);
  return lines.join('\n');
}

function normalizeInput(rawContent: string): string {
  // Pre-process content: force all chords to preferred enharmonic spellings (Sharps)
  // and fix spacing issues in slash chords (e.g. [A / C#] -> [A/C#]) BEFORE parsing.
  // This ensures transpose and Nashville work correctly.
  let content = rawContent.replace(new RegExp(CHORD_TOKEN.source, 'g'), (chord) => `[${cleanChordName(chord.slice(1, -1))}]`);

  // Also normalize Chords-over-lyrics format (lines with only chords)
  content = content.split('\n').map(line => {
    const isChordLine = /^\s*[A-G][b#]?\S*(?:\s+[A-G][b#]?\S*)+\s*$/m.test(line);
    if (isChordLine) {
      return line.split(/(\s+)/).map(chunk => {
        if (chunk.trim() === '') return chunk;
        return cleanChordName(chunk);
      }).join('');
    }
    return line;
  }).join('\n');

  return content;
}

export function parseSongAutoWithFormat(rawContent: string) {
  return parseNormalized(normalizeInput(rawContent));
}

function parseNormalized(content: string): { song: ChordSheetJS.Song; format: string | null } | null {
  // Detect true ChordPro bracket chords — exclude section labels like [Chorus], [Bridge]
  const bracketContents = (content.match(/\[([A-G][^\]]*)\]/g) || []).map(b => b.slice(1, -1));
  const hasBracketChords = bracketContents.some(c => !SECTION_LABEL_RE.test(c));

  // ChordPro directives like {start_of_verse} or {key: C}
  const hasDirectives = /\{[a-z_]+[:}]/.test(content);

  // Use ChordPro parser when content has real inline [chord] markers or {directives} without chords-over-lyrics
  const hasChordsOverLyrics = /^\s*[A-G][b#]?\S*(?:\s+[A-G][b#]?\S*)+\s*$/m.test(content);
  const isChordPro = hasBracketChords || (hasDirectives && !hasChordsOverLyrics);
  const order = isChordPro ? [0, 1, 2] : [1, 2, 0];

  let lyricsOnly: ParsedSong = null;
  for (const idx of order) {
    const p = PARSERS[idx];
    try {
      const song = p.make().parse(content);
      const hasChords = song.paragraphs.some((par) =>
        par.lines.some((l) =>
          l.items.some((it) => {
            const chords = (it as { chords?: string }).chords;
            if (!chords) return false;
            if (p.format === 'ChordPro' && SECTION_LABEL_RE.test(chords)) return false;
            return true;
          })
        )
      );
      if (hasChords) return { song, format: p.format };
      if (p.format === 'ChordPro') lyricsOnly = song;
    } catch { /* try next parser */ }
  }

  return lyricsOnly ? { song: lyricsOnly, format: null } : null;
}

function parseSongAuto(content: string): ChordSheetJS.Song | null {
  const result = parseSongAutoWithFormat(content);
  return result ? result.song : null;
}

export function detectFormat(content: string): string | null {
  if (!content || !content.trim()) return null;
  const result = parseSongAutoWithFormat(content);
  return result ? result.format : null;
}

export function toChordPro(content: string): string {
  // Separate directive lines from body so x_ directives survive UG parser conversion
  const lines = content.split('\n');
  const directiveLines: string[] = [];
  let bodyStart = 0;
  for (let i = 0; i < lines.length; i++) {
    if (DIRECTIVE_LINE_RE.test(lines[i].trim())) {
      directiveLines.push(lines[i]);
      bodyStart = i + 1;
    } else if (lines[i].trim() === '') {
      bodyStart = i + 1;
    } else {
      break;
    }
  }
  const body = lines.slice(bodyStart).join('\n');
  const song = parseSongAuto(body || content);
  if (!song) return content;
  try {
    let result = new ChordSheetJS.ChordProFormatter({ normalizeChords: false } as Record<string, unknown>).format(song);
    // Remove any directives the formatter produced that we already have in directiveLines
    if (directiveLines.length > 0) {
      const existingNames = new Set(directiveLines.map(l => {
        const m = l.match(DIRECTIVE_RE);
        return m ? m[1].toLowerCase() : '';
      }).filter(Boolean));
      const resultLines = result.split('\n');
      const filtered = resultLines.filter(l => {
        const m = l.match(DIRECTIVE_RE);
        return !(m && existingNames.has(m[1].toLowerCase()));
      });
      result = [...directiveLines, ...filtered].join('\n');
    }
    return result;
  } catch { return content; }
}

// Returns the raw root of the first item that is a real chord (e.g. 'A', 'Am'), or null.
// Section labels are skipped: ChordProParser turns [Chorus] into a chord, and a naive
// root match would read the leading 'C' of "Chorus" as the key.
function firstChordRoot(song: ChordSheetJS.Song): string | null {
  for (const p of song.paragraphs) {
    for (const line of p.lines) {
      for (const item of line.items) {
        const chords = (item as { chords?: string }).chords?.trim();
        if (!chords || SECTION_LABEL_RE.test(chords)) continue;
        const chord = ChordSheetJS.Chord.parse(chords);
        if (chord?.root?.type === 'symbol') return chord.root.toString();
      }
    }
  }
  return null;
}

export function ensureKeyDirective(content: string): string {
  if (extractDirective(content, 'key')) return content;
  try {
    const root = firstChordRoot(new ChordSheetJS.ChordProParser().parse(content));
    if (root) return `{key: ${root}}\n${content}`;
  } catch { /* fall through */ }
  return content;
}

type ParsedSong = ChordSheetJS.Song | null;

export function parseChordPro(content: string): ParsedSong {
  try { return new ChordSheetJS.ChordProParser().parse(content); }
  catch { return null; }
}

export function parseChart(content: string) {
  const normalized = normalizeInput(content);
  const result = parseNormalized(normalized);
  const song = result?.song ?? null;
  // Key lookup historically reads raw ChordPro, even for imported or normalized charts.
  const source = normalized === content && (!result?.format || result.format === 'ChordPro') ? song : parseChordPro(content);
  return { song, source };
}

export function transposeSong(song: ParsedSong, semitones: number): ParsedSong {
  try { return song && semitones ? song.transpose(semitones) : song; }
  catch { return null; }
}

function displaySong(song: ParsedSong, nashville: boolean): ParsedSong {
  if (!song) return null;
  try {
    const fixed = fixChordAccidentals(song);
    return nashville && fixed.key ? convertToNashville(fixed, fixed.key) : fixed;
  } catch { return null; }
}

export function prepareSong(content: string, semitones = 0, nashville = false): ParsedSong {
  return displaySong(transposeSong(parseSongAuto(content), semitones), nashville);
}

export function renderChordPro(content: string, semitones = 0, nashville = false): string {
  return renderSong(content, transposeSong(parseSongAuto(content), semitones), nashville);
}

export function renderSong(content: string, played: ParsedSong, nashville: boolean): string {
  try {
    const song = displaySong(played, nashville);
    if (!song) throw new Error('parse failed');
    return `<div class="chord-sheet">${new ResponsiveHtmlFormatter().format(song)}</div>`;
  } catch {
    return `<pre style="font-family:var(--font-mono);font-size:13px;white-space:pre-wrap;color:var(--text)">${escHtml(content)}</pre>`;
  }
}

function fixChordAccidentals(song: ChordSheetJS.Song): ChordSheetJS.Song {
  return song.mapChordLyricsPairs((pair) => {
    if (SECTION_LABEL_RE.test(pair.chords)) return pair;
    const chords = normalizeChord(pair.chords);
    const chord = ChordSheetJS.Chord.parse(chords);
    if (!chord) return pair;
    // Preserve the app's spelling when native formatters apply their key preference.
    for (const note of [chord.root, chord.bass]) {
      if (note) note.contextualSpelling = true;
    }
    return pair.set({ chords, chordObj: chord });
  });
}

function convertToNashville(song: ChordSheetJS.Song, key: string): ChordSheetJS.Song {
  return song.mapChordLyricsPairs((pair) => {
    const chords = pair.chords.trim();
    if (!chords || SECTION_LABEL_RE.test(chords)) return pair;
    try {
      return pair.changeChord((chord) => chord.toNumeric(key));
    } catch { /* skip */ }
    return pair;
  });
}

export function songKeyInfo(song: ParsedSong) {
  try {
    const key = song?.key;
    const root = key || (song && firstChordRoot(song));
    return { key: root ? normalizeKey(root) : '', hasKey: !!key };
  } catch { return { key: '', hasKey: false }; }
}

export function getSongKey(content: string, semitones = 0): string {
  return songKeyInfo(transposeSong(parseChordPro(content), semitones)).key;
}

export function playInKey(source: ParsedSong, targetKey?: string | null) {
  const written = songKeyInfo(source);
  const transpose = targetKey ? getTransposeDelta(written.key, targetKey) : 0;
  const played = transposeSong(source, transpose);
  const { key, hasKey } = transpose ? songKeyInfo(played) : written;
  return { played, transpose, sourceKey: written.key, currentKey: key, hasKey };
}
