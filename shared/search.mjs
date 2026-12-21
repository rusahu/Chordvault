/** Lowercase with single spaces, the form search text is stored and matched in. */
export const normalizeSearchText = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

/** Space-free lowercase, the form the pinyin column stores. */
export const pinyinKey = (text) => text.replace(/\s+/g, '').toLowerCase();

export const SEARCH_SCORE = { title: 3, artist: 2, pinyin: 1, lyrics: 0 };

export function songQuery(text) {
  const normalized = normalizeSearchText(text);
  return { terms: normalized ? normalized.split(' ') : [], pinyin: pinyinKey(normalized) };
}

// A query can switch scripts within one word. Compare aligned forms of the same field only.
export function includesTerm(forms, term) {
  if (forms.some(form => form.includes(term))) return true;
  if (forms.length < 2 || !/\p{Script=Han}/u.test(term)) return false;
  const aligned = forms.filter(form => form.length === forms[0].length);
  if (aligned.length < 2) return false;
  for (let start = 0; start <= forms[0].length - term.length; start++) {
    let offset = 0;
    while (offset < term.length && aligned.some(form => form[start + offset] === term[offset])) offset++;
    if (offset === term.length) return true;
  }
  return false;
}
