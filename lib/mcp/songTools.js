const { z } = require('zod');
const { pageMeta, pageOffset } = require('../../shared/paging.mjs');
const { songListOptions } = require('../validation');
const { getRevision } = require('../revisions');
const { getSong, getVersions, createSong, updateSong, createVersion } = require('../songOperations');
const Song = require('../models/song');
const Tags = require('../models/tags');
const { resource } = require('./write');
const { canViewSongVisibility } = require('../songAccess');
const { id, visibility, edit, page, search, content, changedFields, changes } = require('./fields');

function summary({ id, title, artist, key, language, tags, visibility, version_count }) {
  return { id, title, artist, key, language, tags, visibility, version_count };
}

function searchSongs({ user }, input) {
  const filters = songListOptions({ ...input, tags: input.tags?.join(',') });
  const result = input.source === 'mine' ? Song.listForUser(user.id, filters) : Song.listPublic({ ...filters, userId: user.id });
  return { ...result, songs: result.songs.map(summary) };
}

function detail({ user }, { id }) {
  resource(user, 'song', id, true);
  const song = getSong(user, id);
  const parent = song.parent_id && Song.findById(song.parent_id);
  const parent_id = parent?.status === 'active' && canViewSongVisibility(user, parent) ? parent.id : null;
  return { ...summary(song), bpm: song.bpm, youtube_url: song.youtube_url, content: song.content,
    parent_id, revision: getRevision('song', id) };
}

function versions({ user }, { id, page, limit }) {
  const items = getVersions(user, id);
  const start = pageOffset(page, limit);
  return { versions: items.slice(start, start + limit).map(summary), ...pageMeta(items.length, page, limit) };
}

function create({ user }, input) {
  const visibility = input.visibility ?? 'private';
  return { ...createSong(user, { ...input, visibility, format_detected: 'chordpro' }), visibility };
}

function version({ user }, input) {
  const visibility = input.visibility ?? 'private';
  return { ...createVersion(user, input.id, input, visibility), visibility };
}

function update({ user }, input, song) {
  const fields = changedFields(input, ['content', 'visibility']);
  updateSong(user, input.id, input.content ? { ...input, format_detected: 'chordpro' } : input);
  const visibility = input.visibility ?? song.visibility;
  return { id: input.id, visibility, changed_fields: fields, changes: changes(song, { visibility }, ['visibility']) };
}

const read = { scopes: ['songs:read'] };
const write = { scopes: ['songs:write'], kind: 'song' };
const songTools = [
  { ...read, name: 'search_songs', description: 'Search song families in your library or the public library.',
    fields: { ...search, language: z.string().max(30).optional(), tags: z.array(z.string().max(100)).max(30).optional() }, run: searchSongs },
  { ...read, name: 'get_song', description: 'Read an active ChordPro chart and its current revision.', fields: { id }, run: detail },
  { ...read, name: 'get_song_versions', description: 'List visible versions of a song.', fields: { id, ...page }, run: versions },
  { ...read, name: 'list_tags', description: 'List configured song tags.', fields: {}, run: () => ({ tags: Tags.getTags() }) },
  { ...write, name: 'create_song', description: 'Save a new ChordPro song. Defaults to private.', fields: { content, visibility }, run: create },
  { ...write, name: 'update_song', description: 'Edit your chart or its visibility after reading the latest revision.',
    fields: { id, ...edit, content: content.optional(), visibility }, run: update },
  { ...write, name: 'create_song_version', copy: true, description: 'Create a private-by-default arrangement of a visible song.',
    fields: { id, ...edit, content, visibility }, run: version },
];

module.exports = { songTools };
