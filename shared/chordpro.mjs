const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Value of `{name: value}` at the start of a line (leading spaces allowed, any case), or null. */
export function extractDirective(content, name) {
  const m = content.match(new RegExp(`^[ \\t]*\\{${escapeRe(name)}:\\s*([^}]*)\\}`, 'im'));
  return m ? m[1].trim() : null;
}

/** Whole-number tempo within [min, max], else null. */
export function parseBpm(value, min, max) {
  const s = value?.trim();
  if (!s || !/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

export const SONG_FIELDS = {
  title: { directive: 'title', column: 'title' },
  artist: { directive: 'artist', column: 'artist' },
  bpm: { directive: 'tempo', column: 'bpm' },
  youtubeUrl: { directive: 'x_youtube', column: 'youtube_url' },
  tags: { directive: 'x_tags', column: 'tags' },
  language: { directive: 'x_language', column: 'language' },
  key: { directive: 'key', column: 'key' },
};

export function readSongMetadata(content) {
  return Object.fromEntries(Object.entries(SONG_FIELDS).map(([field, { directive }]) =>
    [field, extractDirective(content, directive)]));
}
