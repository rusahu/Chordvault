const { STATUS, LIMITS } = require('./constants');
const { parseId, requireId, assertValid, validateSetlistInput, validateTargetKey, canonicalTargetKey, validateNashville, validateContentOverride } = require('./validation');
const { AppError, requireFound, requireChanged } = require('./errors');
const Setlist = require('./models/setlist');
const Song = require('./models/song');
const { maskSetlistEntry, canViewSongVisibility } = require('./songAccess');
const { normalizeVisibility } = require('../shared/access.mjs');

const requireSetlistId = raw => requireId(raw, 'Invalid setlist ID');

function resolveSetlist(setlistId, userId) {
  return requireFound(Setlist.findById(setlistId, userId), 'Setlist not found');
}

const findOwnSetlist = (rawId, user) => resolveSetlist(requireSetlistId(rawId), user.id);

const withEntries = (setlist, user) => ({ ...setlist, entries: Setlist.getEntries(setlist.id).map(entry => maskSetlistEntry(entry, user)) });

const storedTargetKey = key => (key == null ? null : canonicalTargetKey(key));

function getSetlist(user, rawId, source = 'mine') {
  const id = requireSetlistId(rawId);
  const list = source === 'public' ? requireFound(Setlist.findPublicById(id), 'Setlist not found') : resolveSetlist(id, user.id);
  return withEntries(list, user);
}

function createSetlist(user, input) {
  const { name, visibility, event_date } = input;
  assertValid(validateSetlistInput(name, event_date, visibility));
  const vis = normalizeVisibility(visibility);
  const result = Setlist.create(user.id, name.trim(), vis, event_date || null);
  return { id: result.lastInsertRowid, name: name.trim() };
}

function updateSetlist(user, rawId, input) {
  const id = requireSetlistId(rawId);
  const { name, visibility, event_date } = input;
  assertValid(validateSetlistInput(name, event_date, visibility));
  requireChanged(Setlist.update(id, user.id, name.trim(), normalizeVisibility(visibility), event_date || null), 'Setlist not found');
  return { success: true };
}

function addEntry(user, rawId, input) {
  const { id } = findOwnSetlist(rawId, user);
  const { song_id, target_key, nashville } = input;
  if (!song_id) throw new AppError('song_id is required', 400);
  const songIdParsed = requireId(song_id, 'Invalid song_id');
  assertValid(validateTargetKey(target_key));
  assertValid(validateNashville(nashville));
  const song = requireFound(Song.findById(songIdParsed), 'Song not found');
  if (song.status === STATUS.PENDING) throw new AppError('Cannot add a pending correction to a setlist', 400);
  if (!canViewSongVisibility(user, song)) throw new AppError('Cannot add a private song you don\'t own', 403);
  const result = Setlist.addSongEntry(id, songIdParsed, { targetKey: storedTargetKey(target_key), nashville });
  return { entry_id: result.entry_id, position: result.position };
}

function updateEntry(user, rawId, rawEntryId, input) {
  const setlistId = requireSetlistId(rawId);
  const entryId = requireId(rawEntryId, 'Invalid entry ID');
  resolveSetlist(setlistId, user.id);
  const { target_key, nashville, content_override } = input;
  assertValid(validateTargetKey(target_key));
  assertValid(validateNashville(nashville));
  assertValid(validateContentOverride(content_override));
  requireChanged(Setlist.updateSongEntry(entryId, setlistId, {
    targetKey: storedTargetKey(target_key),
    targetKeyProvided: 'target_key' in input,
    nashville,
    contentOverride: content_override,
  }), 'Entry not found');
  return { success: true };
}

function removeEntry(user, rawId, rawEntryId) {
  const setlistId = requireSetlistId(rawId);
  const entryId = requireId(rawEntryId, 'Invalid entry ID');
  resolveSetlist(setlistId, user.id);
  requireChanged(Setlist.deleteSongEntry(entryId, setlistId), 'Entry not found');
  return { success: true };
}

function reorderEntries(user, rawId, input) {
  const { id } = findOwnSetlist(rawId, user);
  const { entry_ids } = input;
  if (!Array.isArray(entry_ids)) throw new AppError('entry_ids array is required', 400);
  if (entry_ids.length > LIMITS.MAX_REORDER) throw new AppError('Too many entries', 400);
  const parsedIds = entry_ids.map(e => parseId(e));
  if (parsedIds.some(e => e === null)) throw new AppError('All entry_ids must be valid integers', 400);
  if (new Set(parsedIds).size !== parsedIds.length) throw new AppError('Duplicate entry_ids are not allowed', 400);
  const entries = Setlist.entryIds(id);
  if (parsedIds.length !== entries.length) throw new AppError('entry_ids count must match the number of entries in the setlist', 400);
  const entryIds = new Set(entries);
  if (parsedIds.some(e => !entryIds.has(e))) throw new AppError('entry_ids must be the entries of this setlist', 400);
  Setlist.reorderEntries(id, parsedIds);
  return { success: true };
}

module.exports = { requireSetlistId, getSetlist, createSetlist, updateSetlist, addEntry, updateEntry, removeEntry, reorderEntries };
