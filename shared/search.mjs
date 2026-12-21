/** Lowercase with single spaces, the form search text is stored and matched in. */
export const normalizeSearchText = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** Space-free lowercase, the form the pinyin column stores. */
export const pinyinKey = (text) => text.replace(/\s+/g, '').toLowerCase();

export const SEARCH_SCORE = { title: 3, artist: 2, pinyin: 1, lyrics: 0 };

export function songQuery(text) {
  const normalized = normalizeSearchText(text);
  return { terms: normalized ? normalized.split(' ') : [], pinyin: pinyinKey(normalized) };
}
