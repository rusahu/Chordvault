import * as ChordSheetJS from 'chordsheetjs';
import { escHtml } from './util';
import { normalizeChord } from './keys';
import { SECTION_LABEL_RE } from './chordTokens';

/** Text of a comment line, or null. ChordSheetJS 18 sends `{comment: x}` as a Tag on a plain line. */
function commentText(l: ChordSheetJS.Line): string | null {
  const firstItem = l.items[0];
  if (firstItem instanceof ChordSheetJS.Tag && firstItem.isComment()) return firstItem.value || '';
  if (l.type !== 'comment') return null;
  if (firstItem && 'content' in firstItem) return firstItem.content || '';
  return firstItem && 'lyrics' in firstItem ? firstItem.lyrics || '' : '';
}

const UNTYPED = ['none', 'indeterminate'];

/** The cleaned label of a line that holds only a section label (a comment, a lyric or a bracket chord), else null. */
function lineLabel(l: ChordSheetJS.Line | undefined, comment = l && commentText(l)): string | null {
  if (!l) return null;
  let text = comment?.trim();
  if (text === undefined) {
    const first = l.items[0];
    if (!first || !('lyrics' in first)) return null;
    const lyrics = (first.lyrics || '').trim();
    const chords = (first.chords || '').trim();
    // Only one of them should be present for a pure label line
    if (!lyrics === !chords) return null;
    text = lyrics || chords;
  }
  return SECTION_LABEL_RE.test(text) ? text.replace(/[[\]:]/g, '').trim() : null;
}

/** CSS class for a written label: "Pre Chorus" and "Pre-Chorus" become prechorus, "Verse 1" becomes verse. */
const labelType = (label: string) => label.toLowerCase().replace(/[^a-z]/g, '');

/** Heading for a section directive with no label: pre_chorus becomes "Pre Chorus". */
const typeHeading = (type: string) => type.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const labelRow = (label: string) => `<div class="row"><h3 class="label">${escHtml(label)}</h3></div>`;

export class ResponsiveHtmlFormatter {
  format(song: ChordSheetJS.Song): string {
    return song.paragraphs.map(p => this.renderParagraph(p)).join('');
  }

  private renderParagraph(p: ChordSheetJS.Paragraph): string {
    const content = p.lines.map(l => this.renderLine(l)).join('');
    // Promote an untyped paragraph whose first line is a label (helps CSS match)
    const firstLabel = UNTYPED.includes(p.type) ? lineLabel(p.lines[0]) : null;
    const type = firstLabel ? labelType(firstLabel) : p.type;

    // The paragraph must have content, which prevents empty badges for metadata
    const hasRenderableContent = p.lines.some(l =>
      l.items.some(it => ('lyrics' in it && it.lyrics?.trim()) || ('chords' in it && it.chords?.trim()))
    );
    const heading = !UNTYPED.includes(type) && !content.includes('class="label"') && hasRenderableContent
      ? labelRow(p.label || typeHeading(type)) : '';

    return `<div class="paragraph ${type}">${heading}${content}</div>`;
  }

  private renderLine(l: ChordSheetJS.Line): string {
    const comment = commentText(l);
    const label = lineLabel(l, comment);
    if (label !== null) return labelRow(label);
    if (comment !== null) return `<div class="comment">${escHtml(comment)}</div>`;

    const content = l.items.map(it => this.renderItem(it as ChordSheetJS.ChordLyricsPair)).join('');
    return `<div class="row">${content}</div>`;
  }

  private renderItem(it: ChordSheetJS.ChordLyricsPair): string {
    const lyrics = it.lyrics || '';

    // No lyrics, or whitespace-only lyrics (chord-only rows like intros and
    // instrumental breaks). Render an empty lyric span so CSS (.lyrics:empty)
    // collapses the otherwise-blank line. The chord sets the column width, so
    // horizontal spacing between chords is preserved.
    if (!lyrics.trim()) {
      const chord = it.chords ? normalizeChord(it.chords) : '';
      return `<span class="column"><span class="chord">${escHtml(chord)}</span><span class="lyrics"></span></span>`;
    }

    // Split lyrics by whitespace chunks. We treat any sequence of spaces as one unit
    // so the browser doesn't wrap "inside" the spacing between chords.
    const chunks = lyrics.split(/(\s+)/).filter((chunk: string) => chunk !== '');
    let chordPlaced = false;

    return chunks.map((chunk: string) => {
      const isSpace = /\s+/.test(chunk);

      // If we've already placed the chord for this item, and this is a space,
      // output it as raw text. To prevent ugly wrapping between multiple spaces,
      // we ensure this raw text chunk is an unbreakable unit.
      if (isSpace && chordPlaced) {
        return escHtml(chunk);
      }

      // If we haven't placed the chord yet, or if it's a word, wrap in a column.
      // The chord is only attached to the VERY FIRST chunk (word or space).
      const rawChord = chordPlaced ? '' : (it.chords || '');
      const currentChord = normalizeChord(rawChord);
      chordPlaced = true;

      const chords = `<span class="chord">${escHtml(currentChord)}</span>`;
      const lyricText = escHtml(chunk);
      return `<span class="column">${chords}<span class="lyrics">${lyricText}</span></span>`;
    }).join('');
  }
}
