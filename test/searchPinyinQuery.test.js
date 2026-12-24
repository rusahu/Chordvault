const test = require('node:test');
const assert = require('node:assert/strict');
const { addUser, addSong, titles } = require('./helpers/songQuery');

const u = addUser('u');
addSong(u, '主的喜樂', '{title: 主的喜樂}\n[G]a', { artist: '大衛' });
addSong(u, 'Amazing Grace', '{title: Amazing Grace}\n[C]b', { artist: 'Newton' });

test('full-syllable pinyin finds the Chinese song', () => {
  assert.deepEqual(titles('xile'), ['主的喜樂']);
});

test('pinyin with spaces is matched (spaces stripped)', () => {
  assert.deepEqual(titles('zhu de'), ['主的喜樂']);
});

test('short (<3 char) pinyin still matches via LIKE fallback', () => {
  // 大衛 -> dawei ; "da" is 2 chars, below the trigram floor
  assert.deepEqual(titles('da'), ['主的喜樂']);
});

test('CJK query still matches (no regression)', () => {
  assert.deepEqual(titles('喜樂'), ['主的喜樂']);
});

test('English query still matches its title, not the pinyin song', () => {
  assert.deepEqual(titles('amazing'), ['Amazing Grace']);
});

test('pinyinKey drops spaces and lowercases', () => {
  const { pinyinKey } = require('../lib/searchUtils');
  assert.equal(pinyinKey(' Zhu Mi  Shi '), 'zhumishi');
});
