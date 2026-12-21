import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import { exportSongPdf, exportSetlistPdf } from '../pdf-export';
import { PDFDocument } from 'pdf-lib';
import type { Setlist, SetlistEntry } from '../../types/setlist';

// vitest root is frontend/; import.meta.url is not a file: URL under Vite
const FONT = resolve(process.cwd(), 'src/assets/NotoSansTC.ttf');

// Pull the drawn text back out of the PDF. Text is written as Identity-H glyph
// ids, so it has to be mapped back through the font's ToUnicode CMap — which is
// exactly what a PDF reader does when you select and copy.
function textRuns(bytes: Uint8Array) {
  const buf = Buffer.from(bytes);
  const raw = buf.toString('latin1');
  const streams: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) continue;
    try {
      streams.push(inflateSync(buf.subarray(start, end)).toString('latin1'));
    } catch {
      /* not a deflate stream */
    }
  }
  const map: Record<string, string> = {};
  for (const s of streams) {
    for (const block of s.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
      for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g))
        map[p[1].toLowerCase()] = String.fromCodePoint(parseInt(p[2], 16));
    for (const block of s.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
      for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        const [from, to, uni] = [parseInt(p[1], 16), parseInt(p[2], 16), parseInt(p[3], 16)];
        for (let i = from; i <= to; i++)
          map[i.toString(16).padStart(4, '0')] = String.fromCodePoint(uni + i - from);
      }
  }
  return [...streams.join('').matchAll(/BT([\s\S]*?)ET/g)].map((block) => {
    const fontSize = Number(block[1].match(/\/F\d+ ([\d.]+) Tf/)?.[1]);
    const position = block[1].match(/([-\d.]+) ([-\d.]+) Td/);
    const text = [...block[1].matchAll(/<([0-9a-fA-F]+)>\s*Tj/g)]
      .map((x) => (x[1].match(/..../g) ?? []).map((g) => map[g.toLowerCase()] ?? '').join(''))
      .join('');
    return { text, fontSize, x: Number(position?.[1]), y: Number(position?.[2]) };
  });
}

const textOf = (bytes: Uint8Array) => textRuns(bytes).map((run) => run.text).join('');

let capturedBlob: Blob;
const lastPdf = async () => new Uint8Array(await capturedBlob.arrayBuffer());

beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string) => new Response(readFileSync(
    url.includes('Semibold') ? FONT.replace('.ttf', '-Semibold.ttf') : FONT,
  )));
  // jsdom has no object URLs and won't follow a download, so intercept the blob.
  // Patch the statics only — replacing the whole URL global breaks `new URL()`.
  URL.createObjectURL = (blob: Blob) => {
    capturedBlob = blob;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => {};
  // jsdom logs "navigation to another Document" for every download click
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

const song = (content: string, title = 'T') => ({ title, artist: 'A', content, bpm: null });
const opts = { transpose: 0, nashville: false, fontSize: 0 };

describe('exportSongPdf', () => {
  it('keeps a wrapped bilingual title above metadata and the first chord', async () => {
    const title = '奇異恩典 Amazing Grace — 恩典與盼望 Grace and Hope';
    const content = `{title: ${title}}\n{artist: Traditional}\n{key: C}\n[C]奇異恩典，何等甘甜，[G]我罪已得[F]赦免\n`;
    await exportSongPdf(song(content, title), { ...opts, fontSize: 2 });
    const bytes = await lastPdf();
    const runs = textRuns(bytes);
    const key = runs.find((run) => run.text === 'Key of C')!;
    const artist = runs.find((run) => run.text === 'Traditional')!;
    const chord = runs.find((run) => run.text === 'C')!;
    const titleRuns = runs.filter((run) => run.fontSize === 26);
    expect(titleRuns.map((run) => run.text).join(' ')).toBe(title);
    expect(Math.min(...titleRuns.map((run) => run.y)) - key.y).toBeGreaterThanOrEqual(20);
    expect(key.y - artist.y).toBeGreaterThanOrEqual(14);
    expect(artist.y - chord.y).toBeGreaterThanOrEqual(14);
    const lyrics = runs.find((run) => run.text.includes('奇異恩典，何等甘甜'))!;
    expect(chord.fontSize / lyrics.fontSize).toBeCloseTo(1);
    expect(await pageCount(bytes)).toBe(1);
  });

  it('writes English lyrics as real text', async () => {
    await exportSongPdf(song('{key: G}\n[G]Amazing grace how [C]sweet the sound\n'), opts);
    expect(textOf(await lastPdf())).toContain('Amazing grace how');
  });

  // The release blocker: with the stock config CJK is dropped silently, with no
  // error and no tofu. If this ever fails, exported Chinese songs are missing text.
  it('writes Chinese lyrics as real text', async () => {
    await exportSongPdf(song('{key: G}\n[G]奇異恩典 何等甘[C]甜\n', '奇異恩典'), opts);
    const text = textOf(await lastPdf());
    for (const ch of '奇異恩典何等甘甜') expect(text).toContain(ch);
  });

  // Header items carry their own font settings and ignore fonts.*, so a CJK
  // title/artist vanishes unless those are patched too.
  it('keeps a CJK title and artist in the header', async () => {
    await exportSongPdf(song('{title: 奇異恩典}\n{artist: 讚美之泉}\n{key: G}\n[G]大同\n'), opts);
    const text = textOf(await lastPdf());
    expect(text).toContain('奇異恩典');
    expect(text).toContain('讚美之泉');
  });

  it('applies transpose', async () => {
    await exportSongPdf(song('{key: G}\n[G]a [C]b\n'), { ...opts, transpose: 2 });
    const text = textOf(await lastPdf());
    expect(text).toContain('A');
    expect(text).toContain('D');
  });

  it('applies number notation', async () => {
    await exportSongPdf(song('{key: G}\n[G]a [C]b\n'), { ...opts, nashville: true });
    const text = textOf(await lastPdf());
    expect(text).toContain('1');
    expect(text).toContain('4');
  });

  it('keeps number notation after transposing', async () => {
    await exportSongPdf(song('{key: G}\n[G]a [C]b\n'), { ...opts, transpose: 2, nashville: true });
    expect(textOf(await lastPdf()).replace(/\s+/g, '')).toContain('1a4b');
  });

  it('simplifies enharmonic spellings after transposing', async () => {
    await exportSongPdf(song('{key: C}\n[B]x [E]y\n'), { ...opts, transpose: 1 });
    expect(textOf(await lastPdf()).replace(/\s+/g, '')).toContain('CxFy');
  });

  it('reports characters no font can draw', async () => {
    const missing = await exportSongPdf(song('{key: G}\n[G]안녕하세요\n'), opts);
    expect(missing.length).toBeGreaterThan(0);
  });

  it('reports nothing for a plain English song', async () => {
    expect(await exportSongPdf(song('{key: G}\n[G]hello\n'), opts)).toEqual([]);
  });
});

const entry = (n: number, over: Partial<SetlistEntry> = {}): SetlistEntry => ({
  entry_id: n,
  song_id: n,
  title: `Song ${n}`,
  artist: 'A',
  content: `{title: Song ${n}}\n{key: G}\n[G]la la la\n`,
  content_override: null,
  target_key: null,
  nashville: 0,
  bpm: null,
  youtube_url: null,
  language: 'en',
  ...over,
});

const setlist = (entries: SetlistEntry[]): Setlist => ({
  id: 1,
  name: 'Sunday',
  visibility: 'private',
  event_date: null,
  entries,
});

// pdf-lib writes compressed object streams, so count pages by reloading it
const pageCount = async (bytes: Uint8Array) =>
  (await PDFDocument.load(bytes)).getPageCount();

describe('exportSetlistPdf', () => {
  it('respects zero size and notation overrides alongside inherited defaults', async () => {
    const content = '{key: G}\n[G]Grace\n';
    const entries = [entry(1, { content, _font: 0, _num: 0 }), entry(2, { content })];
    await exportSetlistPdf(setlist(entries), { nashville: true, fontSize: 2 });
    const runs = textRuns(await lastPdf());
    const chords = runs.filter(run => run.text === 'G' || run.text === '1');
    expect(chords.map(run => run.text)).toEqual(['G', '1']);
    expect(chords[1].fontSize - chords[0].fontSize).toBe(2);
  });

  it('merges one page per song', async () => {
    await exportSetlistPdf(setlist([entry(1), entry(2), entry(3)]), { nashville: false, fontSize: 0 });
    expect(await pageCount(await lastPdf())).toBe(3);
  });

  it('skips private placeholders', async () => {
    const entries = [entry(1), entry(2, { is_private_placeholder: true }), entry(3)];
    await exportSetlistPdf(setlist(entries), { nashville: false, fontSize: 0 });
    expect(await pageCount(await lastPdf())).toBe(2);
  });

  it('rejects a setlist with nothing exportable', async () => {
    await expect(
      exportSetlistPdf(setlist([entry(1, { is_private_placeholder: true })]), {
        nashville: false,
        fontSize: 0,
      }),
    ).rejects.toThrow('No exportable songs');
  });

  it('applies per-entry target key', async () => {
    await exportSetlistPdf(setlist([entry(1, { target_key: 'A' })]), { nashville: false, fontSize: 0 });
    expect(textOf(await lastPdf())).toContain('A');
  });

  it('prefers content_override over the song content', async () => {
    const over = { content_override: '{title: Song 1}\n{key: C}\n[C]overridden words\n' };
    await exportSetlistPdf(setlist([entry(1, over)]), { nashville: false, fontSize: 0 });
    expect(textOf(await lastPdf())).toContain('overridden');
  });

  it('gathers undrawable characters from every entry', async () => {
    const entries = [entry(1), entry(2, { content: '{key: G}\n[G]안녕\n' })];
    const missing = await exportSetlistPdf(setlist(entries), { nashville: false, fontSize: 0 });
    expect(missing.length).toBeGreaterThan(0);
  });
});
