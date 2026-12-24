const test = require('node:test');
const assert = require('node:assert/strict');
const { addUser, addSong, titles } = require('./helpers/songQuery');

const u = addUser('u');

// term "amazing": in title (oldest), in artist (middle), in lyrics only (NEWEST)
addSong(u, 'Amazing Grace', '{title: Amazing Grace}\n[G]sweet sound', { artist: 'Newton', updatedAt: '2024-01-01' });
addSong(u, 'Grace Alone', '{title: Grace Alone}\n[C]love', { artist: 'Amazing Band', updatedAt: '2025-01-01' });
addSong(u, 'Old Rugged Cross', '{title: Old Rugged Cross}\ntruly amazing to sing', { artist: 'x', updatedAt: '2026-12-31' });

test('title match ranks above artist match ranks above lyric-only match (not by recency)', () => {
  // 'Old Song' (added below, also lyric-only) is inserted at module load before any
  // test body runs, so it's already present here too: same rank tier and time as
  // 'Old Rugged Cross', so the higher id comes first.
  assert.deepEqual(titles('amazing'), ['Amazing Grace', 'Grace Alone', 'Old Song', 'Old Rugged Cross']);
});

// CJK ranking also applies on the short-query (<3 char) LIKE path
addSong(u, '喜樂', '{title: 喜樂}\n[G]a', { artist: '某人', updatedAt: '2024-01-01' }); // title match
addSong(u, '平安夜', '{title: 平安夜}\n這是喜樂的歌 到永遠', { artist: '某人', updatedAt: '2026-12-31' }); // lyric-only, newest

test('short CJK query ranks title match above newer lyric-only match', () => {
  assert.deepEqual(titles('喜樂'), ['喜樂', '平安夜']);
});

// reordered multi-word query: FTS matches both via AND, but ranking must still
// recognize "grace amazing" as hitting the title "Amazing Grace" (word order independent)
addSong(u, 'Old Song', '{title: Old Song}\nthis is amazing, so much grace here', { artist: 'x', updatedAt: '2026-12-31' }); // lyric-only, newest

test('reordered multi-word query ranks title match above newer lyric-only match', () => {
  const results = titles('grace amazing');
  assert.equal(results[0], 'Amazing Grace');
  assert.ok(results.includes('Old Song'));
  assert.ok(results.indexOf('Amazing Grace') < results.indexOf('Old Song'));
});
