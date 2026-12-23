const { queryList } = require('../pagination');
const { db } = require('../db');
const { STATUS, VISIBILITY } = require('../constants');
const { getSongSearch, getTagFilter } = require('../searchUtils');
const { computeSongHash } = require('../songHash');
const { dedupeSongs } = require('../importDedup');
const { AppError, requireFound } = require('../errors');
const { canManageSong, isAdminRole } = require('../auth');
const { visibleToViewer, familyRootId } = require('../songAccess');

const familyKey = alias => `COALESCE(${alias}.parent_id, ${alias}.id)`;

// Prepared statements for song-related queries (static ones)
const findByIdStmt = db.prepare('SELECT s.*, u.username, u.display_name FROM songs s JOIN users u ON s.user_id = u.id WHERE s.id = ?');

const countVersionStmt = db.prepare(`
  SELECT COUNT(*) as count FROM songs s
  WHERE ${familyKey('s')} = COALESCE(?, ?) AND s.status = ? AND ${visibleToViewer('s')}
`);


const updateStmt = db.prepare(`
  UPDATE songs SET title=?, artist=?, key=?, content=?, visibility=?, youtube_url=?, format_detected=?, bpm=?, tags=?, language=?, content_hash=?, updated_at=CURRENT_TIMESTAMP
  WHERE id=?
`);

const deleteStmt = db.prepare('DELETE FROM songs WHERE id = ?');
const ownedStmt = db.prepare('SELECT 1 FROM songs WHERE id = ? AND user_id = ?');
const deletePendingCorrectionsStmt = db.prepare('DELETE FROM songs WHERE parent_id = ? AND status = ?');

// Corrections go first: deleting the parent would set their parent_id to NULL (ON DELETE SET NULL).
const deleteSongTransaction = db.transaction((id, userId) => {
  if (userId !== null && !ownedStmt.get(id, userId)) return { changes: 0 };
  deletePendingCorrectionsStmt.run(id, STATUS.PENDING);
  return deleteStmt.run(id);
});

const getVersionsStmt = db.prepare(`
  SELECT s.id, s.title, s.artist, s.key, s.created_at, s.updated_at, s.parent_id, s.youtube_url, u.username, u.display_name
  FROM songs s JOIN users u ON s.user_id = u.id
  WHERE (s.id = ? OR s.parent_id = ?) AND s.status = ? AND ${visibleToViewer('s')}
  ORDER BY s.created_at ASC
`);

const getCorrectionsStmt = db.prepare(`
  SELECT c.id, c.content, c.youtube_url, c.created_at, c.correction_target_verified, u.username, u.display_name
  FROM songs c JOIN users u ON c.user_id = u.id
  WHERE c.parent_id = ? AND c.status = ?
  ORDER BY c.created_at ASC
`);

const getPendingCorrectionsStmt = db.prepare(`
  SELECT c.id, c.title, c.created_at, c.parent_id, c.correction_target_verified, COALESCE(u.display_name, u.username) AS submitter
  FROM songs c JOIN users u ON c.user_id = u.id
  WHERE c.status = ?
  ORDER BY c.created_at ASC
`);

const reviewTargetsStmt = db.prepare(`
  SELECT s.id, s.title, u.username, u.display_name FROM songs s JOIN users u ON u.id = s.user_id
  WHERE ${familyKey('s')} = ? AND s.status = ? AND (s.user_id = ? OR ?)
  ORDER BY s.id
`);

function reviewRow({ correction_target_verified, ...row }) {
  return { ...row, needs_target: !correction_target_verified };
}

function getCorrections(targetId, reviewer) {
  const rows = getCorrectionsStmt.all(targetId, STATUS.PENDING).map(reviewRow);
  if (rows.some(row => row.needs_target)) {
    const targets = reviewTargetsStmt.all(targetId, STATUS.ACTIVE, reviewer.id, Number(isAdminRole(reviewer.role)));
    for (const row of rows) if (row.needs_target) row.targets = targets;
  }
  return rows;
}

const countSongsStmt = db.prepare('SELECT COUNT(*) as count FROM songs');
const countPendingStmt = db.prepare('SELECT COUNT(*) as count FROM songs WHERE status = ?');
const countNoFormatStmt = db.prepare("SELECT COUNT(*) as count FROM songs WHERE format_detected IS NULL AND content != '' AND status = ?");
const languageDistributionStmt = db.prepare(`
  SELECT language, COUNT(*) as count FROM songs
  WHERE status = ? AND language != ''
  GROUP BY language
  ORDER BY count DESC
`);
const getRecentSongsStmt = db.prepare(`
  SELECT s.id, s.title, s.artist, s.visibility, s.created_at, u.username, u.display_name
  FROM songs s JOIN users u ON s.user_id = u.id
  ORDER BY s.created_at DESC LIMIT ?
`);

const selectUserHashesStmt = db.prepare('SELECT content_hash FROM songs WHERE user_id = ?');

const exportUserStmt = db.prepare(`SELECT s.id, s.title, s.content FROM songs s WHERE s.status = ? AND ${visibleToViewer('s')}`);
const exportAdminStmt = db.prepare('SELECT id, title, content FROM songs WHERE status = ?');

const updateContentStmt = db.prepare('UPDATE songs SET content = ?, content_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');

function reviewCorrection(id, reviewer) {
  const correction = findByIdStmt.get(id);
  if (correction?.status !== STATUS.PENDING) throw new AppError('Pending correction not found', 404);
  if (!correction.parent_id) throw new AppError('Correction has no parent song', 400);
  const original = requireFound(findByIdStmt.get(correction.parent_id), 'Original song not found');
  if (!canManageSong(reviewer, original.user_id)) throw new AppError('Only the song owner or admins can manage corrections', 403);
  return { correction, original };
}

const approveCorrection = db.transaction((id, reviewer, targetId) => {
  const { correction, original } = reviewCorrection(id, reviewer);
  if (correction.correction_target_verified && targetId != null && targetId !== original.id)
    throw new AppError('This correction belongs to another arrangement', 409);
  if (!correction.correction_target_verified && targetId == null)
    throw new AppError('Select the arrangement for this earlier correction', 409);
  const target = targetId == null || targetId === original.id ? original : findByIdStmt.get(targetId);
  if (target?.status !== STATUS.ACTIVE || (!correction.correction_target_verified && familyRootId(target) !== original.id))
    throw new AppError('Select an active arrangement in the recorded family', 409);
  if (!canManageSong(reviewer, target.user_id)) throw new AppError('Only the song owner or admins can manage corrections', 403);
  updateContentStmt.run(correction.content, computeSongHash(correction.content), target.id);
  deleteStmt.run(id);
  return { success: true, target_id: target.id };
});

const deleteCorrection = db.transaction((id, reviewer) => {
  reviewCorrection(id, reviewer);
  return deleteStmt.run(id);
});

const insertStmt = db.prepare(`
  INSERT INTO songs (user_id, title, artist, key, content, visibility, parent_id, youtube_url, format_detected, bpm, tags, status, language, content_hash, correction_target_verified)
  VALUES (@userId, @title, @artist, @key, @content, @visibility, @parentId, @youtubeUrl, @formatDetected, @bpm, @tags, @status, @language, @contentHash, @verified)
`);

/** Stores trimmed content and its hash; only new songs record a detected format. */
function insertSong(userId, meta, content, { visibility, parentId = null, formatDetected = null, status = STATUS.ACTIVE }) {
  const trimmed = content.trim();
  return insertStmt.run({
    userId, title: meta.title, artist: meta.artist, key: meta.key, youtubeUrl: meta.youtube_url, bpm: meta.bpm, tags: meta.tags, language: meta.language,
    content: trimmed, visibility, parentId, formatDetected, status, contentHash: computeSongHash(trimmed), verified: Number(status === STATUS.PENDING),
  });
}

const insertImportedTransaction = db.transaction((userId, rows) => {
  for (const row of rows) insertSong(userId, row, row.content, { visibility: row.visibility });
});

const versionCountSql = `(SELECT COUNT(*) FROM songs v WHERE ${familyKey('v')} = ${familyKey('s')} AND v.status = ? AND ${visibleToViewer('v')}) as version_count`;

/** One row per song family: its best-matching, newest version; families by best score, then newest match. */
function listFamilies({ columns, from, where, whereParams, viewerId = 0, unpagedLimit = null }, { q, language, tags = [], page = null, limit = null } = {}) {
  const search = q?.trim() ? getSongSearch(q) : null;
  let body = ` FROM ${from}${search ? search.join : ''} WHERE ${where}`;
  const bodyParams = [...whereParams];
  if (search) {
    body += search.sql;
    bodyParams.push(...search.params);
  }
  if (language?.trim()) {
    body += ' AND s.language = ?';
    bodyParams.push(language.trim());
  }
  const tagFilter = getTagFilter(tags);
  body += tagFilter.sql;
  bodyParams.push(...tagFilter.params);
  const ranked = `SELECT id, family_score, family_updated FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY family ORDER BY score DESC, updated_at DESC, id DESC) AS family_rank,
      MAX(score) OVER (PARTITION BY family) AS family_score, MAX(updated_at) OVER (PARTITION BY family) AS family_updated
    FROM (SELECT s.id, ${familyKey('s')} AS family, s.updated_at, ${search ? search.score : '0'} AS score${body})
  ) WHERE family_rank = 1`;
  return queryList(db, {
    sql: `SELECT ${columns}, ${versionCountSql} FROM ${from} JOIN (${ranked}) r ON r.id = s.id ORDER BY r.family_score DESC, r.family_updated DESC, s.id DESC`,
    params: [STATUS.ACTIVE, VISIBILITY.PUBLIC, viewerId, ...(search ? search.scoreParams : []), ...bodyParams],
    countSql: `SELECT COUNT(DISTINCT ${familyKey('s')}) as count${body}`,
    countParams: bodyParams,
    page, limit, resultKey: 'songs', unpagedLimit,
  });
}

module.exports = {
  // Read operations
  findById: (id) => findByIdStmt.get(id),
  getVersionCount: (parentId, songId, userId) => countVersionStmt.get(parentId, songId, STATUS.ACTIVE, VISIBILITY.PUBLIC, userId).count,
  listByUser: (targetUserId, { page = null, limit = null } = {}) => listFamilies({
    columns: 's.id, s.title, s.artist, s.key, s.bpm, s.tags, s.language, s.updated_at',
    from: 'songs s',
    where: 's.user_id = ? AND s.visibility = ? AND s.status = ?',
    whereParams: [targetUserId, VISIBILITY.PUBLIC, STATUS.ACTIVE],
  }, { page, limit }),
  getVersions: (rootId, userId) => getVersionsStmt.all(rootId, rootId, STATUS.ACTIVE, VISIBILITY.PUBLIC, userId),
  getCorrections,

  listForUser: (userId, filters = {}) => listFamilies({
    columns: 's.id, s.title, s.artist, s.key, s.bpm, s.tags, s.language, s.visibility, s.created_at, s.updated_at',
    from: 'songs s',
    where: 's.user_id = ? AND s.status = ?',
    whereParams: [userId, STATUS.ACTIVE],
    viewerId: userId,
  }, filters),

  listPublic: ({ userId = 0, ...filters } = {}) => listFamilies({
    columns: 's.id, s.title, s.artist, s.key, s.bpm, s.tags, s.language, s.visibility, s.updated_at, u.username, u.display_name',
    from: 'songs s JOIN users u ON s.user_id = u.id',
    where: 's.visibility = ? AND s.status = ?',
    whereParams: [VISIBILITY.PUBLIC, STATUS.ACTIVE],
    viewerId: userId,
    unpagedLimit: 100,
  }, filters),

  // Write operations
  create: (userId, meta, content, visibility, formatDetected) => insertSong(userId, meta, content, { visibility, formatDetected }),

  update: (id, meta, content, visibility, formatDetected) => {
    return updateStmt.run(meta.title, meta.artist, meta.key, content, visibility, meta.youtube_url, formatDetected, meta.bpm, meta.tags, meta.language, computeSongHash(content.trim()), id);
  },

  delete: (id, userId = null) => deleteSongTransaction(id, userId),

  importSongs: (userId, songs) => {
    const existing = new Set(selectUserHashesStmt.all(userId).map((r) => r.content_hash));
    const { toInsert, skipped } = dedupeSongs(existing, songs);
    insertImportedTransaction(userId, toInsert);
    return { imported: toInsert.length, skipped };
  },

  createVersion: (userId, parentId, meta, content, visibility, formatDetected) => insertSong(userId, meta, content, { visibility, parentId, formatDetected }),

  createCorrection: (userId, parentId, meta, content) => insertSong(userId, meta, content, { visibility: VISIBILITY.PUBLIC, parentId, status: STATUS.PENDING }),

  approveCorrection,
  deleteCorrection,

  // Admin stats operations
  count: () => countSongsStmt.get().count,
  countPending: () => countPendingStmt.get(STATUS.PENDING).count,
  countNoFormat: () => countNoFormatStmt.get(STATUS.ACTIVE).count,
  getLanguageDistribution: () => languageDistributionStmt.all(STATUS.ACTIVE),
  getRecent: (limit) => getRecentSongsStmt.all(limit),
  getPendingCorrections: () => getPendingCorrectionsStmt.all(STATUS.PENDING).map(reviewRow),

  iterateExportable(userId, isAdmin) {
    return isAdmin
      ? exportAdminStmt.iterate(STATUS.ACTIVE)
      : exportUserStmt.iterate(STATUS.ACTIVE, VISIBILITY.PUBLIC, userId);
  },
};
