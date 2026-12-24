const test = require('node:test');
const assert = require('node:assert/strict');
const { addUser, addSong, titles } = require('./helpers/songQuery');

const u = addUser('u');
addSong(u, 'Amazing Grace', '{title: Amazing Grace}\n[G]a');

test('multi-word query matches regardless of word order', () => {
  assert.deepEqual(titles('grace amazing'), ['Amazing Grace']);
});

test('multi-word query tolerates extra whitespace', () => {
  assert.deepEqual(titles('amazing   grace'), ['Amazing Grace']);
});

test('single-word query still matches', () => {
  assert.deepEqual(titles('amazing'), ['Amazing Grace']);
});

test('all words must be present (AND, not OR)', () => {
  assert.deepEqual(titles('amazing missing'), []);
});
