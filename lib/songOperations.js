const { canManageSong } = require('./auth');
const { STATUS, LIMITS } = require('./constants');
const { requireId, assertValid, validateSongInput, validateVisibility, validateSongMetadata } = require('./validation');
const { AppError, requireFound } = require('./errors');
const Song = require('./models/song');
const { canViewSongVisibility, familyRootId } = require('./songAccess');
const { splitTags } = require('../shared/tags.mjs');
const { normalizeVisibility } = require('../shared/access.mjs');
const { readSongMetadata, parseBpm } = require('../shared/chordpro.mjs');

function extractMetadata(content) {
  const { title, artist, key, bpm, youtubeUrl, tags, language } = readSongMetadata(content);
  return {
    title: title || '',
    artist: artist || '',
    key: key || '',
    bpm: parseBpm(bpm, LIMITS.MIN_BPM, LIMITS.MAX_BPM),
    youtube_url: youtubeUrl || null,
    tags: splitTags(tags).join(',') || null,
    language: language || '',
  };
}

/** Every song save: the submitted text, then the metadata stored from the saved text (an edit without text keeps the stored text). */
function checkSongSave({ content, format_detected }, { fallbackContent = null } = {}) {
  const error = validateSongInput({ content, format_detected, requireContent: fallbackContent === null });
  if (error) return { error };
  const saved = fallbackContent === null ? content : content?.trim() || fallbackContent;
  const meta = extractMetadata(saved);
  const metaError = validateSongMetadata(meta);
  return metaError ? { error: metaError } : { meta, content: saved };
}

function requireSongSave(body, options) {
  const { error, ...saved } = checkSongSave(body, options);
  assertValid(error);
  return saved;
}

function findSong(rawId) {
  return requireFound(Song.findById(requireId(rawId, 'Invalid song ID')), 'Song not found');
}

function getSong(user, rawId) {
  const song = findSong(rawId);
  if (song.status === STATUS.PENDING) {
    const isOriginalOwner = user && song.parent_id && Song.findById(song.parent_id)?.user_id === user.id;
    if (!canManageSong(user, song.user_id) && !isOriginalOwner) throw new AppError('Song not found', 404);
  }
  if (!canViewSongVisibility(user, song)) throw new AppError('Song not found', 404);
  // Include version_count for single song view
  const versionCount = Song.getVersionCount(song.parent_id, song.id, user?.id ?? 0);
  const { correction_target_verified: _, ...detail } = song;
  return { ...detail, version_count: versionCount };
}

function getVersions(user, rawId) {
  const song = findSong(rawId);
  if (song.status !== STATUS.ACTIVE || !canViewSongVisibility(user, song)) throw new AppError('Song not found', 404);
  return Song.getVersions(familyRootId(song), user?.id ?? 0);
}

function createSong(user, input) {
  const { content, format_detected, visibility } = input;
  const { meta } = requireSongSave(input);
  assertValid(validateVisibility(visibility));

  const fmt = format_detected?.trim() || null;
  const finalVisibility = normalizeVisibility(visibility);
  const result = Song.create(user.id, meta, content, finalVisibility, fmt);
  return { id: result.lastInsertRowid };
}

function updateSong(user, rawId, input) {
  const id = requireId(rawId, 'Invalid song ID');
  const existing = Song.findById(id);
  if (!existing || !canManageSong(user, existing.user_id)) throw new AppError('Song not found or not yours', 404);
  const { format_detected, visibility } = input;
  const { meta, content: finalContent } = requireSongSave(input, { fallbackContent: existing.content });
  assertValid(validateVisibility(visibility));

  const fmt = format_detected !== undefined ? (format_detected?.trim() || null) : existing.format_detected;
  const finalVisibility = visibility !== undefined ? normalizeVisibility(visibility) : existing.visibility;
  Song.update(id, meta, finalContent, finalVisibility, fmt);
  return { success: true };
}

function createVersion(user, rawId, input, visibilityOverride) {
  const original = findSong(rawId);
  if (original.status !== STATUS.ACTIVE) throw new AppError('Song not found', 404);

  if (!canViewSongVisibility(user, original)) throw new AppError('Not authorized', 403);

  const { content } = input;
  const { meta } = requireSongSave({ content });
  const parentId = familyRootId(original);
  const result = Song.createVersion(user.id, parentId, meta, content, visibilityOverride ?? original.visibility, visibilityOverride ? 'chordpro' : null);
  return { id: result.lastInsertRowid };
}

module.exports = { findSong, checkSongSave, requireSongSave, getSong, getVersions, createSong, updateSong, createVersion };
