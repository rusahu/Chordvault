const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, user } = require('./helpers/app');
const { getRevision, initializeRevisions } = require('../lib/revisions');
const songs = require('../lib/songOperations');
const lists = require('../lib/setlistOperations');
const owner = user('owner');
const other = user('other');
after(() => db.close());

test('same-second saves, entry changes, rollback and cascades are visible across transports', () => {
  const { id } = songs.createSong(owner, { content: '{title: Test}\n[C]Song', visibility: 'private' });
  const revision = () => getRevision('song', id);
  const initial = revision();
  assert.throws(() => songs.getSong(other, id), { status: 404 });
  songs.updateSong(owner, id, { content: '{title: Test}\n[D]Song' });
  const first = revision();
  assert.notEqual(first, initial);
  songs.updateSong(owner, id, { content: '{title: Test}\n[G]Song' });
  assert.notEqual(first, revision());
  const list = lists.createSetlist(owner, { name: 'Practice', visibility: 'private' });
  const stable = revision();
  const current = () => getRevision('setlist', list.id);
  const revisions = [current()];
  const ids = ['D','F'].map(target_key => {
    const entry = lists.addEntry(owner, list.id, { song_id: id, target_key });
    revisions.push(current());
    return entry.entry_id;
  });
  lists.reorderEntries(owner, list.id, { entry_ids: [...ids].reverse() });
  revisions.push(current());
  assert.throws(() => lists.reorderEntries(owner, list.id, { entry_ids: [ids[0], ids[0]] }), { status: 400 });
  lists.updateEntry(owner, list.id, ids[0], { content_override: '[D]Override' });
  revisions.push(current());
  assert.throws(db.transaction(() => {
    lists.removeEntry(owner, list.id, ids[1]);
    throw new Error('rollback');
  }), /rollback/);
  assert.equal(current(), revisions.at(-1));
  lists.removeEntry(owner, list.id, ids[1]);
  revisions.push(current());
  initializeRevisions(db);
  assert.equal(revision(), stable);
  assert.equal(current(), revisions.at(-1));
  db.prepare('DELETE FROM songs WHERE id = ?').run(id);
  revisions.push(current());
  assert.equal(new Set(revisions).size, revisions.length);
  assert.deepEqual(db.pragma('foreign_key_check'), []);
});
