process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../lib/db');
const Song = require('../lib/models/song');
const Setlist = require('../lib/models/setlist');
const fixture = require('./fixtures/search-parity.json');

db.exec("INSERT INTO users (id, username, password_hash) VALUES (1, 'owner', 'x')");
const song = db.prepare("INSERT INTO songs (id, user_id, title, artist, content, visibility, status, parent_id, updated_at) VALUES (?, 1, ?, '', ?, 'public', 'active', ?, '2026-01-01')");
fixture.titles.forEach((title, i) => song.run(i + 1, title, i === 9 ? '[C]A_B' : '[C]Sing', i === 11 ? 11 : null));
db.exec("UPDATE songs SET artist='église' WHERE id=16; UPDATE songs SET content='[C]Église' WHERE id=17");
db.exec("INSERT INTO users (id, username, password_hash) VALUES (2, 'other', 'x')");
const filtered = db.prepare(`INSERT INTO songs (id, user_id, title, visibility, parent_id, language, tags, content, status, updated_at)
  VALUES (@id, @user_id, @title, @visibility, @parent_id, @language, @tags, 'Sing', 'active', '2026-01-01')`);
for (const row of fixture.filtered.rows) {
  filtered.run({ user_id: 1, visibility: 'public', parent_id: null, language: 'en', tags: 'choir', ...row });
}
const list = db.prepare("INSERT INTO setlists (id, user_id, name, visibility, updated_at) VALUES (?, 1, ?, 'public', '2026-01-01')");
fixture.setlists.forEach((name, i) => list.run(i + 11, name));

test('filtered pages count only visible versions and select the right version', () => {
  for (const own of [true, false]) {
    const expected = own ? fixture.filtered.own : fixture.filtered.public;
    for (const page of [1, 2, 3]) {
      const filters = { ...fixture.filtered.query, page, userId: 1 };
      const { songs, ...meta } = own ? Song.listForUser(1, filters) : Song.listPublic(filters);
      assert.deepEqual(meta, { total: 2, totalPages: 2, page, limit: 1 });
      assert.deepEqual(songs.map(s => [s.id, s.version_count]), expected.slice(page - 1, page));
    }
  }
});

for (const [q, ids] of fixture.songs) test('song search matches downloaded order for ' + q, () => {
  for (const read of [Song.listPublic, filters => Song.listForUser(1, filters)]) {
    const result = read({ q, userId: 1, page: 1, limit: 10 });
    assert.deepEqual(result.songs.map(row => row.id), ids);
    assert.equal(result.total, ids.length);
    assert.equal(result.totalPages, ids.length ? 1 : 0);
    if (ids.includes(12)) assert.equal(result.songs[0].version_count, 2);
  }
});
for (const [q, ids] of fixture.lists) test('setlist search matches downloaded order for ' + q, () => {
  for (const read of [Setlist.listPublic, filters => Setlist.listForUser(1, filters)]) {
    assert.deepEqual(read({ q }).map(row => row.id), ids);
  }
});
