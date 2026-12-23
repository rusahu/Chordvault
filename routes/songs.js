const express = require('express');
const yazl = require('yazl');
const { requireAuth, requireAdmin, optionalAuth, isAdminRole, canManageSong, viewerId } = require('../lib/auth');
const { STATUS, LIMITS } = require('../lib/constants');
const { validateListQuery, validateObjectBody, requireId, validateVisibility, parsePaginationParams, songListOptions } = require('../lib/validation');
const { AppError, requireFound, requireChanged } = require('../lib/errors');
const { DEMO_MODE } = require('../lib/demo');
const { makeUniqueNamer } = require('../lib/exportFilename');
const Song = require('../lib/models/song');
const User = require('../lib/models/user');
const Tags = require('../lib/models/tags');
const { normalizeVisibility } = require('../shared/access.mjs');
const { canViewSongVisibility } = require('../lib/songAccess');
const { findSong, checkSongSave, requireSongSave, getSong, getVersions, createSong, updateSong, createVersion } = require('../lib/songOperations');

function assertManagesCorrections(user, ownerId, action) {
  if (!canManageSong(user, ownerId)) throw new AppError(`Only the song owner or admins can ${action} corrections`, 403);
}

function createSongsRouter() {
  const router = express.Router();
  router.use(validateObjectBody);

  router.get('/songs', requireAuth, validateListQuery, (req, res) => {
    res.json(Song.listForUser(req.user.id, songListOptions(req.query)));
  });

  router.get('/songs/public', optionalAuth, validateListQuery, (req, res) => {
    res.json(Song.listPublic({ ...songListOptions(req.query), userId: viewerId(req) }));
  });

  router.get('/songs/export', requireAuth, (req, res) => {
    const isAdmin = isAdminRole(req.user.role);
    const date = new Date().toISOString().slice(0, 10);
    const zip = new yazl.ZipFile();
    res.attachment(`chordvault-export-${date}.zip`);
    zip.outputStream.on('error', (err) => {
      console.error('Export zip error:', err.message);
      res.destroy(err);
    });
    zip.outputStream.pipe(res);
    res.on('close', () => {
      if (!res.writableFinished) zip.outputStream.destroy();
    });
    const nameFor = makeUniqueNamer();
    for (const row of Song.iterateExportable(req.user.id, isAdmin)) {
      zip.addBuffer(Buffer.from(row.content, 'utf8'), nameFor(row.title, row.id));
    }
    zip.end();
  });

  router.get('/users/:username/songs', validateListQuery, (req, res) => {
    const user = requireFound(User.findByUsername(req.params.username), 'User not found');
    res.json(Song.listByUser(user.id, parsePaginationParams(req.query.page, req.query.limit)));
  });

  router.get('/tags', (_req, res) => res.json({ tags: Tags.getTags() }));

  router.get('/songs/:id', optionalAuth, (req, res) => {
    res.json(getSong(req.user, req.params.id));
  });

  router.post('/songs', requireAuth, (req, res) => {
    res.json(createSong(req.user, req.body));
  });

  router.post('/songs/import', requireAuth, requireAdmin, (req, res) => {
    const { songs } = req.body;
    if (!Array.isArray(songs)) throw new AppError('Request body must contain a "songs" array', 400);
    if (DEMO_MODE && songs.length > LIMITS.DEMO_MAX_IMPORT) throw new AppError(`Demo mode: import limited to ${LIMITS.DEMO_MAX_IMPORT} songs`, 400);
    if (songs.length > LIMITS.MAX_IMPORT) throw new AppError(`Maximum ${LIMITS.MAX_IMPORT} songs per import`, 400);

    const errors = [];
    const valid = [];

    songs.forEach((s, i) => {
      const { error, meta } = !s || typeof s !== 'object' || Array.isArray(s) ? { error: 'Song must be an object' } : checkSongSave({ content: s.content });
      if (error) { errors.push({ index: i, error }); return; }
      const visError = validateVisibility(s.visibility);
      if (visError) { errors.push({ index: i, error: visError }); return; }
      valid.push({
        index: i,
        ...meta,
        content: s.content.trim(),
        visibility: normalizeVisibility(s.visibility),
      });
    });

    let result;
    try {
      result = Song.importSongs(req.user.id, valid);
    } catch (e) {
      console.error('Import failed:', e.message);
      throw new AppError('Import failed. Please check your data and try again.', 500);
    }
    res.json({ imported: result.imported, skipped: result.skipped, errors });
  });

  router.put('/songs/:id', requireAuth, (req, res) => {
    res.json(updateSong(req.user, req.params.id, req.body));
  });

  router.delete('/songs/:id', requireAuth, (req, res) => {
    const id = requireId(req.params.id, 'Invalid song ID');
    requireChanged(Song.delete(id, isAdminRole(req.user.role) ? null : req.user.id), 'Song not found or not yours');
    res.json({ success: true });
  });

  router.post('/songs/:id/version', requireAuth, (req, res) => {
    res.json(createVersion(req.user, req.params.id, req.body));
  });

  router.get('/songs/:id/versions', optionalAuth, (req, res) => {
    res.json(getVersions(req.user, req.params.id));
  });

  router.post('/songs/:id/correction', requireAuth, (req, res) => {
    const original = findSong(req.params.id);
    if (original.status === STATUS.PENDING) throw new AppError('Cannot correct a pending correction', 400);
    if (!canViewSongVisibility(req.user, original)) throw new AppError('Cannot submit corrections on private songs', 403);
    const { content } = req.body;
    const { meta } = requireSongSave({ content });
    const result = Song.createCorrection(req.user.id, original.id, meta, content);
    res.json({ id: result.lastInsertRowid });
  });

  router.get('/songs/:id/corrections', requireAuth, (req, res) => {
    const song = findSong(req.params.id);
    assertManagesCorrections(req.user, song.user_id, 'view');
    res.json(Song.getCorrections(song.id, req.user));
  });

  router.put('/corrections/:id/approve', requireAuth, (req, res) => {
    const id = requireId(req.params.id, 'Invalid correction ID');
    const targetId = req.body.target_id == null ? null : requireId(req.body.target_id, 'Invalid arrangement ID');
    res.json(Song.approveCorrection(id, req.user, targetId));
  });

  router.delete('/corrections/:id', requireAuth, (req, res) => {
    Song.deleteCorrection(requireId(req.params.id, 'Invalid correction ID'), req.user);
    res.json({ success: true });
  });

  return router;
}

module.exports = { createSongsRouter };
