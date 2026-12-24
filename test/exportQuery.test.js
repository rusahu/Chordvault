const test = require('node:test');
const assert = require('node:assert/strict');
const { addUser, addSong } = require('./helpers/songQuery');
const Song = require('../lib/models/song');

const alice = addUser('alice');
const bob = addUser('bob');

const aPublic = addSong(alice, 'A Public', '{title: A Public}\n[G]a');
const aPrivate = addSong(alice, 'A Private', '{title: A Private}\n[G]a', { visibility: 'private' });
const bPublic = addSong(bob, 'B Public', '{title: B Public}\n[C]b');
const bPrivate = addSong(bob, 'B Private', '{title: B Private}\n[C]b', { visibility: 'private' });
const aPending = addSong(alice, 'A Pending', '{title: A Pending}\n[D]c', { status: 'pending' });

const ids = (userId, isAdmin) => [...Song.iterateExportable(userId, isAdmin)].map((r) => r.id).sort((x, y) => x - y);

test('regular user gets public songs plus own private, never others private, never pending', () => {
  assert.deepEqual(ids(alice, false), [aPublic, aPrivate, bPublic].sort((x, y) => x - y));
  assert.ok(!ids(alice, false).includes(bPrivate));
  assert.ok(!ids(alice, false).includes(aPending));
});

test('admin gets every active song including other users private', () => {
  assert.deepEqual(ids(bob, true), [aPublic, aPrivate, bPublic, bPrivate].sort((x, y) => x - y));
  assert.ok(!ids(bob, true).includes(aPending));
});

test('rows carry title and content for zipping', () => {
  const row = [...Song.iterateExportable(alice, false)].find((r) => r.id === aPublic);
  assert.equal(row.title, 'A Public');
  assert.match(row.content, /A Public/);
});
