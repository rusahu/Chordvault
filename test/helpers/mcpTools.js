const assert = require('node:assert/strict');

const songReads = ['search_songs', 'get_song', 'get_song_versions', 'list_tags'];
const readTools = [...songReads, 'search_setlists', 'get_setlist'];
const allTools = [
  ...readTools, 'create_song', 'update_song', 'create_song_version',
  'create_setlist', 'update_setlist', 'duplicate_setlist',
  'add_setlist_song', 'update_setlist_entry', 'reorder_setlist', 'remove_setlist_song',
];

async function expectTools(client, expected) {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), expected.toSorted());
  return tools;
}

module.exports = { expectTools, songReads, readTools, allTools };
