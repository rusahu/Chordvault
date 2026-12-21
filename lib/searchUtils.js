const OpenCC = require('opencc-js');
const { includesTerm, normalizeSearchText, pinyinKey, songQuery, SEARCH_SCORE } = require('../shared/search.mjs');

// Initialize converters once to avoid reloading dictionaries
const convertToTrad = OpenCC.Converter({ from: 'cn', to: 'tw' });
const convertToSimp = OpenCC.Converter({ from: 'tw', to: 'cn' });

function searchForms(text) {
  const raw = text || '';
  return [...new Set([raw, convertToTrad(raw), convertToSimp(raw)].map(normalizeSearchText))];
}

const quoteFts = word => `"${word.replace(/"/g, '""')}"`;

function matchesField(value, term) {
  const text = normalizeSearchText(value || '');
  if (text.includes(term)) return 1;
  if (!/\p{Script=Han}/u.test(term) || !/\p{Script=Han}/u.test(text)) return 0;
  return Number(includesTerm(searchForms(text), term));
}

// Limit expansion to one trigram. The exact check below handles the rest of a mixed-script word.
function indexedTerm(word) {
  if (!/\p{Script=Han}/u.test(word)) return quoteFts(word);
  let prefixes = [''];
  for (const char of [...word].slice(0, 3)) {
    const forms = searchForms(char);
    prefixes = prefixes.flatMap(prefix => forms.map(form => prefix + form));
  }
  return '(' + prefixes.map(quoteFts).join(' OR ') + ')';
}

function getSongSearch(q) {
  const { terms, pinyin } = songQuery(q);
  const join = ' JOIN songs_search ss ON s.id = ss.rowid';
  const match = columns => terms.map(() =>
    '(' + columns.map(column => `search_contains(${column}, ?)`).join(' OR ') + ')'
  ).join(' AND ');
  const score = `CASE WHEN ${match(['s.title'])} THEN ${SEARCH_SCORE.title}
    WHEN ${match(['s.artist'])} THEN ${SEARCH_SCORE.artist}
    WHEN instr(ss.pinyin, ?) THEN ${SEARCH_SCORE.pinyin} ELSE ${SEARCH_SCORE.lyrics} END`;
  const scoreParams = [...terms, ...terms, pinyin];

  // Trigrams cannot match a term shorter than three code points.
  const indexed = terms.every(word => [...word].length >= 3);
  const params = [];
  let sql = '';
  if (indexed) {
    const words = terms.map(indexedTerm).join(' AND ');
    params.push(`{title artist lyrics}:(${words}) OR pinyin:${quoteFts(pinyin)}`);
    sql = ' AND songs_search MATCH ?';
  }
  if (!indexed || /\p{Script=Han}/u.test(q)) {
    const columns = ['ss.title', 'ss.artist', 'ss.lyrics'];
    sql += ` AND ((${match(columns)}) OR instr(ss.pinyin, ?))`;
    params.push(...terms.flatMap(value => columns.map(() => value)), pinyin);
  }
  return { join, sql, params, score, scoreParams };
}

function getSetlistSearch(q) {
  return { sql: ' AND search_contains(s.name, ?)', params: [normalizeSearchText(q)] };
}

/** Songs with at least one of the tags. instr, not LIKE, so `_` and `%` in a name stay literal. */
function getTagFilter(tags) {
  if (!tags?.length) return { sql: '', params: [] };
  const match = "instr(',' || s.tags || ',', ',' || ? || ',') > 0";
  return { sql: ` AND (${tags.map(() => match).join(' OR ')})`, params: tags };
}

module.exports = { getSetlistSearch, getSongSearch, searchForms, matchesField, getTagFilter, pinyinKey };
