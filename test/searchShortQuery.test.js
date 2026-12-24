const test = require('node:test');
const assert = require('node:assert/strict');
const { addUser, addSong, titles } = require('./helpers/songQuery');

const u = addUser('worshipper');
addSong(u, '主的喜樂是我力量', '{title: 主的喜樂是我力量}\n[G]a');

test('3-char CJK substring matches (FTS baseline)', () => {
  assert.deepEqual(titles('的喜樂'), ['主的喜樂是我力量']);
});

test('2-char CJK substring in the MIDDLE matches (was broken: trigram <3 chars)', () => {
  assert.deepEqual(titles('喜樂'), ['主的喜樂是我力量']);
});

test('2-char CJK substring at the START matches', () => {
  assert.deepEqual(titles('主的'), ['主的喜樂是我力量']);
});

test('2-char CJK substring at the END matches', () => {
  assert.deepEqual(titles('力量'), ['主的喜樂是我力量']);
});

test('short simplified query matches a traditional-stored title (variant fallback)', () => {
  // 喜樂 (trad) stored; user types 喜乐 (simp)
  assert.deepEqual(titles('喜乐'), ['主的喜樂是我力量']);
});

test('short query that does not occur returns nothing', () => {
  assert.deepEqual(titles('平安'), []);
});
