const { createHash } = require('node:crypto');
const { db } = require('../db');
const { STATUS, VISIBILITY } = require('../constants');
const { maskSetlistEntry, ENTRY_COLUMNS, visibleToViewer, familyRootId } = require('../songAccess');
const { getSearchVariants } = require('../searchUtils');
const { normalizeSearchText } = require('../../shared/search.mjs');

const songsQuery = db.prepare(`
  SELECT s.id, s.user_id, s.title, s.artist, s.key, s.content, s.visibility,
         s.parent_id, s.youtube_url, s.format_detected, s.bpm, s.tags,
         s.language, s.status, s.created_at, s.updated_at, u.username,
         ss.lyrics AS search_lyrics, ss.pinyin AS search_pinyin
  FROM songs s JOIN users u ON u.id = s.user_id
  LEFT JOIN songs_search ss ON ss.rowid = s.id
  WHERE s.status = ? AND ${visibleToViewer('s')}
  ORDER BY s.id
`);
const setlistsQuery = db.prepare('SELECT id, user_id, name, visibility, event_date, created_at, updated_at FROM setlists WHERE user_id = ? ORDER BY id');
const entriesQuery = db.prepare(`
  SELECT ss.setlist_id, ${ENTRY_COLUMNS}, so.status
  FROM setlist_songs ss JOIN setlists sl ON sl.id = ss.setlist_id
  JOIN songs so ON so.id = ss.song_id JOIN users u ON u.id = so.user_id
  WHERE sl.user_id = ? ORDER BY ss.setlist_id, ss.position, ss.id
`);

function searchForms(text) {
  const { qClean, qTrad, qSimp } = getSearchVariants(text || '');
  return [...new Set([qClean, qTrad, qSimp].map(normalizeSearchText))];
}

function snapshot(user) {
  const catalog = [];
  const songs = songsQuery.all(STATUS.ACTIVE, VISIBILITY.PUBLIC, user.id).map(({ search_lyrics, search_pinyin, ...song }) => {
    const familyId = familyRootId(song);
    const { content: _, ...metadata } = song;
    catalog.push({ ...metadata, familyId, search: {
      title: searchForms(song.title), artist: searchForms(song.artist),
      lyrics: searchForms(search_lyrics), pinyin: search_pinyin || '',
    } });
    return { ...song, familyId };
  });
  const bySetlist = new Map();
  for (const { setlist_id, status, ...entry } of entriesQuery.all(user.id)) {
    const safe = status === STATUS.ACTIVE ? maskSetlistEntry(entry, user)
      : maskSetlistEntry({ ...entry, visibility: VISIBILITY.PRIVATE, song_user_id: -1 }, null);
    if (!bySetlist.has(setlist_id)) bySetlist.set(setlist_id, []);
    bySetlist.get(setlist_id).push(safe);
  }
  const setlists = setlistsQuery.all(user.id).map(sl => {
    const entries = bySetlist.get(sl.id) || [];
    return { ...sl, entries, song_count: entries.length, username: user.username, search: searchForms(sl.name) };
  });
  return { schemaVersion: 1, accountId: user.id, songs, catalog, setlists };
}

// Reading sqlite_schema pins the read snapshot before checking the connection's change markers.
const markers = db.prepare(`
  SELECT total_changes() AS changes, (SELECT data_version FROM pragma_data_version) AS version
  FROM sqlite_schema LIMIT 1
`);

function createSnapshotReader(buildSnapshot = snapshot) {
  const tags = new Map();
  let previous;
  return db.transaction((user, conditionalTag) => {
    const current = markers.get();
    if (current.changes !== previous?.changes || current.version !== previous?.version) tags.clear();
    previous = current;
    const key = `${user.id}/${user.role}`;
    const cached = tags.get(key);
    if (cached && cached === conditionalTag) return { etag: cached };
    const body = JSON.stringify(buildSnapshot(user));
    const etag = `"${createHash('sha256').update(body).digest('hex')}"`;
    tags.set(key, etag);
    return { etag, body: etag === conditionalTag ? undefined : body };
  });
}

module.exports = { snapshot, createSnapshotReader };
