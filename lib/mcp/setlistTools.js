const { z } = require('zod');
const { pageMeta, pageOffset } = require('../../shared/paging.mjs');
const { setlistListOptions } = require('../validation');
const { getRevision } = require('../revisions');
const { LIMITS } = require('../constants');
const { AppError, requireFound } = require('../errors');
const Setlist = require('../models/setlist');
const operations = require('../setlistOperations');
const { requireScopes, resource } = require('./write');
const { id, visibility, edit, page, search, entry, changes, changedFields } = require('./fields');

function summary({ id, name, visibility, event_date, song_count }) {
  return { id, name, visibility, event_date, song_count };
}

function searchLists({ user }, input) {
  const filters = setlistListOptions(input);
  const result = input.source === 'mine' ? Setlist.listForUser(user.id, filters) : Setlist.listPublic(filters);
  return { ...result, setlists: result.setlists.map(summary) };
}

function detail(access, { id, page, limit, include_charts }) {
  const { user, scopes } = access;
  const list = resource(user, 'setlist', id, true);
  if (include_charts) requireScopes(access, ['songs:read']);
  const count = Setlist.entryCount(id);
  limit = include_charts ? Math.min(5, limit) : limit;
  const rows = Setlist.entryPage(id, user.id, limit, pageOffset(page, limit), include_charts);
  const entries = rows.map(row => {
    const { entry_id, position } = row;
    if (!scopes.includes('songs:read')) return { entry_id, position };
    return row.song_id ? row : { entry_id, position, is_private_placeholder: true };
  });
  return { ...summary(list), entries, ...pageMeta(count, page, limit), revision: getRevision('setlist', id) };
}

function assertCapacity(size) {
  if (size > LIMITS.MAX_REORDER) throw new AppError('Too many entries', 400);
}

function create({ user }, input) {
  const visibility = input.visibility ?? 'private';
  const { id } = operations.createSetlist(user, { ...input, visibility });
  const entry_ids = (input.entries || []).map(item => operations.addEntry(user, id, item).entry_id);
  return { id, visibility, entry_ids };
}

function duplicate(access, input) {
  const source = input.source_id;
  const count = Setlist.entryCount(source);
  assertCapacity(count);
  const result = create(access, input);
  if (Setlist.copyEntries(source, result.id, access.user.id) !== count) {
    throw new AppError('One or more songs are unavailable', 403);
  }
  result.entry_ids = Setlist.entryIds(result.id);
  return result;
}

function update({ user }, input, list) {
  const fields = changedFields(input, ['name', 'event_date', 'visibility']);
  const merged = { ...list, ...input };
  operations.updateSetlist(user, list.id, merged);
  return { id: list.id, visibility: merged.visibility, changed_fields: fields, changes: changes(list, merged, ['visibility']) };
}

function add({ user }, input) {
  const id = input.setlist_id;
  assertCapacity(Setlist.entryCount(id) + 1);
  return { id, ...operations.addEntry(user, id, input) };
}

function editEntry({ user }, input) {
  const { entry_id, setlist_id: id } = input;
  const row = requireFound(Setlist.getEntryById(entry_id, id), 'Entry not found');
  resource(user, 'song', row.song_id, true);
  const fields = changedFields(input, ['target_key', 'content_override']);
  operations.updateEntry(user, id, entry_id, input);
  const saved = Setlist.getEntryById(entry_id, id);
  return { id, entry_id, changed_fields: fields, changes: changes(row, saved, ['target_key']) };
}

function remove({ user }, { setlist_id: id, entry_id }) {
  const row = requireFound(Setlist.getEntryById(entry_id, id), 'Entry not found');
  resource(user, 'song', row.song_id, true);
  operations.removeEntry(user, id, entry_id);
  return { id, entry_id, position: row.position };
}

function reorder({ user }, input) {
  operations.reorderEntries(user, input.setlist_id, input);
  return { id: input.setlist_id, entry_ids: input.entry_ids };
}

const read = { scopes: ['setlists:read'] };
const write = { scopes: ['setlists:write'], kind: 'setlist' };
const withSongs = { ...write, scopes: [...write.scopes, 'songs:read'] };
const name = z.string().trim().min(1).max(LIMITS.MAX_SETLIST_NAME);
const event_date = z.iso.date().nullable().optional();
const metadata = { name, event_date, visibility };
const parent = { setlist_id: id, ...edit };
const setlistTools = [
  { ...read, name: 'search_setlists', description: 'Find setlists by title and date in your library or the public library.',
    fields: { ...search, date_from: z.iso.date().optional(), date_to: z.iso.date().optional() }, run: searchLists },
  { ...read, name: 'get_setlist', description: 'Read a setlist and revision. Song data requires songs:read. Charts are limited to five per page.',
    fields: { id, ...page, include_charts: z.boolean().default(false) }, run: detail },
  { ...write, name: 'create_setlist', description: 'Create an ordered setlist, private by default. Entries and publishing require songs:read.',
    fields: { ...metadata, entries: z.array(z.strictObject(entry)).max(LIMITS.MAX_REORDER).optional() }, run: create },
  { ...write, name: 'update_setlist', description: 'Edit setlist metadata. Publishing requires songs:read.',
    fields: { id, ...edit, ...metadata, name: name.optional() }, run: update },
  { ...withSongs, name: 'add_setlist_song', description: 'Append one song occurrence.', fields: { ...parent, ...entry }, run: add },
  { ...withSongs, name: 'update_setlist_entry', description: 'Change the key or chart override of one occurrence.',
    fields: { ...parent, entry_id: id, target_key: entry.target_key, content_override: z.string().max(LIMITS.MAX_CONTENT).nullable().optional() }, run: editEntry },
  { ...write, name: 'reorder_setlist', description: 'Order all entry IDs exactly once.', fields: { ...parent, entry_ids: z.array(id).max(LIMITS.MAX_REORDER) }, run: reorder },
  { ...withSongs, name: 'remove_setlist_song', destructive: true, description: 'Remove one occurrence. Keeps the library song.',
    fields: { ...parent, entry_id: id }, run: remove },
  { ...withSongs, name: 'duplicate_setlist', copy: true, description: 'Copy a visible setlist with its keys and overrides. Defaults to private with no date.',
    fields: { source_id: id, ...edit, ...metadata }, run: duplicate },
];

module.exports = { setlistTools };
