const OpenCC = require('opencc-js');
const { normalizeSearchText, pinyinKey, songQuery, SEARCH_SCORE } = require('../shared/search.mjs');

// Initialize converters once to avoid reloading dictionaries
const convertToTrad = OpenCC.Converter({ from: 'cn', to: 'tw' });
const convertToSimp = OpenCC.Converter({ from: 'tw', to: 'cn' });

function searchForms(text) {
  const raw = text || '';
  return [...new Set([raw, convertToTrad(raw), convertToSimp(raw)].map(normalizeSearchText))];
}

const quoteFts = word => `"${word.replace(/"/g, '""')}"`;
const like = word => `%${word.replace(/[!%_]/g, '!$&')}%`;

// Each word may use either script, even when one chart mixes both.
function getSongSearch(q) {
  const { terms, pinyin } = songQuery(q);
  const groups = terms.map(searchForms);
  const join = ' JOIN songs_search ss ON s.id = ss.rowid';
  const contains = column => `${column} LIKE ? ESCAPE '!'`;
  const match = columns => groups.map(forms =>
    '(' + forms.flatMap(() => columns.map(contains)).join(' OR ') + ')'
  ).join(' AND ');
  const likes = groups.flat().map(like);
  const score = `CASE WHEN ${match(['s.title'])} THEN ${SEARCH_SCORE.title}
    WHEN ${match(['s.artist'])} THEN ${SEARCH_SCORE.artist}
    WHEN ${contains('ss.pinyin')} THEN ${SEARCH_SCORE.pinyin} ELSE ${SEARCH_SCORE.lyrics} END`;
  const scoreParams = [...likes, ...likes, like(pinyin)];

  // Trigrams cannot match a term shorter than three code points.
  if (groups.some(forms => forms.some(word => [...word].length < 3))) {
    const columns = ['ss.title', 'ss.artist', 'ss.lyrics'];
    const sql = ` AND ((${match(columns)}) OR ${contains('ss.pinyin')})`;
    const params = [...likes.flatMap(value => columns.map(() => value)), like(pinyin)];
    return { join, sql, params, score, scoreParams };
  }

  const words = groups.map(forms => '(' + forms.map(quoteFts).join(' OR ') + ')').join(' AND ');
  const params = [`{title artist lyrics}:(${words}) OR pinyin:${quoteFts(pinyin)}`];
  return { join, sql: ' AND songs_search MATCH ?', params, score, scoreParams };
}

function getSetlistSearch(q) {
  const params = searchForms(q);
  const matches = params.map(() => 'instr(normalize_search(s.name), ?) > 0').join(' OR ');
  return { sql: ` AND (${matches})`, params };
}

/** Songs with at least one of the tags. instr, not LIKE, so `_` and `%` in a name stay literal. */
function getTagFilter(tags) {
  if (!tags?.length) return { sql: '', params: [] };
  const match = "instr(',' || s.tags || ',', ',' || ? || ',') > 0";
  return { sql: ` AND (${tags.map(() => match).join(' OR ')})`, params: tags };
}

module.exports = { getSetlistSearch, getSongSearch, searchForms, getTagFilter, pinyinKey };
