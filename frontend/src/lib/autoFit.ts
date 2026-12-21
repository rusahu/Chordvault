import { fontScaleValue } from './displayPreferences';

interface FitLayout {
  fontSize: number;
  twoCol: boolean;
}

/** Largest and smallest font offsets the Fit action will settle on. */
const FIT_MAX_FONT = 3;
const FIT_MIN_FONT = -3;
/** Breathing room kept above and below the sheet, in px. */
const FIT_MARGIN = 24;
/** Must match the min-width of the .two-col rule in chord-sheet.css. */
const TWO_COL_MIN_WIDTH = 640;

/**
 * Layouts the Fit action will try, best first. Largest font wins; at an equal
 * font size two columns win, since they mean less scrolling.
 */
function fitCandidates(width: number): FitLayout[] {
  const candidates: FitLayout[] = [];
  for (let fontSize = FIT_MAX_FONT; fontSize >= FIT_MIN_FONT; fontSize--) {
    if (width >= TWO_COL_MIN_WIDTH) candidates.push({ fontSize, twoCol: true });
    candidates.push({ fontSize, twoCol: false });
  }
  return candidates;
}

type FitResult = FitLayout & { needsScroll?: boolean };
type Measure = (layout: FitLayout) => { overflow: number; wrapped: boolean } | null;

// A null measurement means the chart would overflow horizontally.
export function selectFit(width: number, measure: Measure): FitResult {
  let wrapped: FitLayout | undefined;
  let shortest: FitLayout | undefined;
  let leastOverflow = Infinity;

  for (const candidate of fitCandidates(width)) {
    const result = measure(candidate);
    if (!result) continue;
    if (result.overflow <= 0) {
      if (!result.wrapped) return candidate;
      wrapped ??= candidate;
    } else if (result.overflow < leastOverflow) {
      shortest = candidate;
      leastOverflow = result.overflow;
    }
  }

  if (wrapped) return wrapped;
  return { ...(shortest ?? { fontSize: FIT_MIN_FONT, twoCol: false }), needsScroll: true };
}

function applyFitLayout(wrap: HTMLElement, { fontSize, twoCol }: FitLayout): void {
  wrap.classList.toggle('two-col', twoCol);
  const scale = fontScaleValue(fontSize);
  if (scale) wrap.style.setProperty('--font-scale', scale);
  else wrap.style.removeProperty('--font-scale');
}

/** Snapshots the wrap's current layout, returning a function that puts it back. */
function captureFitLayout(wrap: HTMLElement): () => void {
  const twoCol = wrap.classList.contains('two-col');
  const scale = wrap.style.getPropertyValue('--font-scale');
  return () => {
    wrap.classList.toggle('two-col', twoCol);
    if (scale) wrap.style.setProperty('--font-scale', scale);
    else wrap.style.removeProperty('--font-scale');
  };
}

/**
 * The smaller of the layout and visual viewports, so mobile browser chrome that
 * is currently hidden cannot be counted as usable height and then reappear when
 * Fit scrolls back to the top. Pinch zoom shrinks the visual viewport without
 * shrinking the screen, so it is ignored while zoomed.
 */
function viewportHeight(): number {
  const visual = window.visualViewport;
  if (!visual || visual.scale > 1) return window.innerHeight;
  return Math.min(window.innerHeight, visual.height);
}

/** Where the sheet starts in the document, independent of the current scroll. */
function documentTop(output: Element): number {
  return output.getBoundingClientRect().top + window.scrollY;
}

/** The playback dock is fixed over the bottom of the screen, so its height is not usable. */
function dockHeight(): number {
  return document.querySelector('.playback-dock')?.getBoundingClientRect().height ?? 0;
}

/**
 * Height the sheet may occupy: the space it actually has where it sits, with the
 * page scrolled to the top. Budgeting a whole screen instead (on the grounds
 * that the header scrolls away) inflated the font until the song fitted at one
 * exact scroll offset and nowhere else. Measured against the viewport and not
 * the wrap, which grows to its own content and so always "fits".
 */
function availableHeight(output: Element): number {
  return viewportHeight() - documentTop(output) - dockHeight() - FIT_MARGIN;
}

/**
 * Chord and lyric pairs are laid out as inline-flex columns that do not shrink,
 * so a bigger font or a narrower column can push a line off the side. The wrap
 * scrolls horizontally to hide that, which reads as "it does not fit".
 */
function fitsHorizontally(wrap: Element): boolean {
  return wrap.scrollWidth <= wrap.clientWidth;
}

// A lyric without spaces can wrap inside one pair even when the row is no taller than that pair.
function wrapsWithinPair(pair: Element, rowWidth: number): boolean {
  if (pair.clientWidth < rowWidth - 1) return false;
  return [...pair.children].some(part => part.clientHeight > parseFloat(getComputedStyle(part).lineHeight) + 1);
}

/**
 * A chord line that wraps drops its tail onto a second visual line, away from
 * the chords above it, so the sheet stops lining up. Two narrow columns cause
 * this long before anything overflows, which is why a layout can measure as
 * fitting and still read as wrong.
 */
function wrapsChordLines(output: Element): boolean {
  for (const row of output.querySelectorAll('.row')) {
    if (row.querySelector('.section-label, h3.label')) continue;
    const pairs = [...row.children];
    if (!pairs.length) continue;
    const tallestPair = Math.max(...pairs.map((pair) => pair.getBoundingClientRect().height));
    if (tallestPair > 0 && row.getBoundingClientRect().height > tallestPair * 1.5) return true;
    const rowWidth = row.clientWidth;
    if (pairs.some(pair => wrapsWithinPair(pair, rowWidth))) return true;
  }
  return false;
}

export function autoFit(): FitResult {
  if (typeof window === 'undefined') return { fontSize: 0, twoCol: false };
  const wrap = document.querySelector<HTMLElement>('.chord-sheet-wrap');
  const output = wrap?.querySelector<HTMLElement>('#chord-output');
  if (!wrap || !output) return { fontSize: 0, twoCol: false };

  const restore = captureFitLayout(wrap);
  try {
    return selectFit(window.innerWidth, candidate => {
      applyFitLayout(wrap, candidate);
      if (!fitsHorizontally(wrap)) return null;
      // The first section's margin can move the sheet when columns change.
      const overflow = output.scrollHeight - availableHeight(output);
      return { overflow, wrapped: overflow <= 0 && wrapsChordLines(output) };
    });
  } finally {
    restore();
  }
}
