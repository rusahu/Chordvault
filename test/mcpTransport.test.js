const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { Client, StreamableHTTPClientTransport } = require('@modelcontextprotocol/client');
process.env.DB_PATH = ':memory:';
const { db } = require('../lib/db');
const { createAccounts } = require('../lib/accounts');
const { createApp } = require('../lib/app');
const { mountMcp } = require('../routes/mcp');
const { allScopes, permissionsFor } = require('../shared/mcpScopes.mjs');
const User = require('../lib/models/user');
const songs = require('../lib/songOperations');
const lists = require('../lib/setlistOperations');
test.after(() => db.close());

async function fixture(t) {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const baseURL = 'http://127.0.0.1:' + listener.address().port;
  const accounts = await createAccounts({ baseURL, password: true, mcp: true, secret: randomUUID() + randomUUID(), logger: { disabled: true } });
  let handler;
  listener.on('request', createApp(() => {}, app => { handler = mountMcp(app, accounts); }));
  t.after(async () => {
    await handler.close();
    listener.closeAllConnections();
    await new Promise(resolve => listener.close(resolve));
  });
  const name = 'test-' + randomUUID();
  const { user } = await accounts.auth.api.signUpEmail({ body: { name, username: name, email: name + '@example.com', password: randomUUID() } });
  const member = accounts.memberships.attach(user.id, () => User.create(name, '!', 'owner'));
  const endpoint = baseURL + '/mcp';
  async function connect(scopes, expiresIn = 86400) {
    const key = await accounts.auth.api.createApiKey({ body: { name: 'test', userId: user.id, permissions: permissionsFor(scopes), expiresIn } });
    const client = new Client({ name: 'fixture', version: '1' });
    t.after(() => client.close());
    const headers = { authorization: 'Bearer ' + key.key };
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), { requestInit: { headers } }));
    const call = async (name, args = {}) => {
      const response = await client.callTool({ name, arguments: args });
      if (response.isError) throw new Error(response.content[0].text);
      return response.structuredContent;
    };
    return { client, headers, call, id: key.id };
  }
  return { connect, endpoint, member, accounts };
}

test('transport validates origin, bearer and size and hides unavailable tools on every request', async t => {
  const { endpoint, connect, accounts } = await fixture(t);
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint, { headers: { origin: 'https://other.invalid' } })).status, 403);
  assert.equal((await fetch(endpoint + '?access_token=no')).status, 401);
  const { client, headers, call, id } = await connect(['songs:read', 'setlists:read']);
  assert.equal((await client.listTools()).tools.length, 6);
  assert.equal((await fetch(endpoint, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ data: 'a'.repeat(1048576) }) })).status, 413);
  await assert.rejects(call('create_song', { content: '[A]' }));
  assert.ok((await call('list_tags')).tags.length);
  db.prepare('DELETE FROM apikey WHERE id = ?').run(id);
  assert.equal((await fetch(endpoint, { headers })).status, 401);
  accounts.config.mcp = false;
  assert.equal((await fetch(endpoint, { headers })).status, 404);
});

test('all 16 tools use restricted visibility, revisions, retry receipts and atomic playlist workflows', async t => {
  const { connect, member } = await fixture(t);
  const { client, call } = await connect(allScopes, null);
  assert.equal((await client.listTools()).tools.length, 16);
  const body = { idempotency_key: randomUUID(), content: '{title: Amazing Grace 恩典}\n{key: C}\n[C]Verse' };
  const chart = await call('create_song', body);
  assert.equal(chart.visibility, 'private');
  assert.deepEqual(await call('create_song', body), chart);
  await assert.rejects(call('create_song', { ...body, visibility: 'public' }), /IDEMPOTENCY_CONFLICT/);
  await assert.rejects(call('create_song', { ...body, user_id: 99 }));
  const detail = await call('get_song', { id: chart.id });
  assert.equal(detail.content, body.content);
  assert.equal((await call('search_songs', { q: 'Amazing' })).total, 1);
  const write = (name, input) => call(name, { idempotency_key: randomUUID(), ...input });
  const source = { id: chart.id, expected_revision: chart.revision };
  const version = await write('create_song_version', { ...source, content: '{title: New}\n[D]Another' });
  assert.equal(version.visibility, 'private');
  assert.equal((await call('get_song_versions', { id: chart.id })).total, 2);
  const edit = await write('update_song', { ...source, visibility: 'public' });
  assert.equal(edit.changes.visibility.before, 'private');
  await assert.rejects(write('update_song', { ...source, visibility: 'private' }), /REVISION_CONFLICT/);
  const limited = await connect(['songs:read', 'songs:write', 'setlists:read', 'setlists:write']);
  await assert.rejects(limited.call('update_song', { ...source, expected_revision: edit.revision, idempotency_key: randomUUID(), visibility: 'private' }), /SCOPE/);
  const entry = { song_id: chart.id, target_key: 'G' };
  const list = await write('create_setlist', { name: 'Sunday', entries: [entry, { ...entry, target_key: 'A' }] });
  const [one, two] = list.entry_ids;
  assert.notEqual(one, two);
  const get = () => call('get_setlist', { id: list.id, include_charts: true });
  assert.deepEqual((await get()).entries.map(row => row.target_key), ['G','A']);
  assert.equal((await call('search_setlists', { q: 'Sunday' })).total, 1);
  const change = (name, revision, fields) => write(name, { setlist_id: list.id, expected_revision: revision, ...fields });
  const moved = await change('reorder_setlist', list.revision, { entry_ids: [two, one] });
  const updated = await change('update_setlist_entry', moved.revision, { entry_id: two, target_key: 'F', content_override: '[F]Repeat' });
  assert.equal((await get()).entries[0].content, '[F]Repeat');
  const copy = await write('duplicate_setlist', { source_id: list.id, expected_revision: updated.revision, name: 'Copy' });
  assert.equal(copy.entry_ids.length, 2);
  const removed = await change('remove_setlist_song', updated.revision, { entry_id: two });
  assert.deepEqual((await get()).entries.map(row => row.entry_id), [one]);
  const added = await change('add_setlist_song', removed.revision, entry);
  const renamed = await write('update_setlist', { id: list.id, name: 'Friday', expected_revision: added.revision });
  assert.equal((await get()).name, 'Friday');
  const foreign = User.create('foreign', '!', 'user');
  const hidden = songs.createSong(foreign, { content: '{title: Hidden}\n[C]Secret', visibility: 'private' });
  const count = () => db.prepare('SELECT COUNT(*) AS n FROM setlists').get().n;
  const previous = count();
  await assert.rejects(write('create_setlist', { name: 'Rollback', entries: [entry, entry, { song_id: hidden.id }] }));
  assert.equal(count(), previous);
  db.prepare("INSERT INTO setlist_songs(setlist_id, song_id, position, content_override) VALUES (?, ?, 3, 'hidden content')").run(list.id, hidden.id);
  const masked = (await get()).entries.at(-1);
  assert.deepEqual(Object.keys(masked).sort(), ['entry_id','is_private_placeholder','position']);
  const onlyLists = await connect(['setlists:read']);
  const page = await onlyLists.call('get_setlist', { id: list.id });
  assert.deepEqual(Object.keys(page.entries[0]).sort(), ['entry_id','position']);
  await assert.rejects(onlyLists.call('get_setlist', { id: list.id, include_charts: true }), /SCOPE/);
  lists.updateSetlist(member, list.id, { name: 'REST', visibility: 'private' });
  await assert.rejects(change('reorder_setlist', renamed.revision, { entry_ids: [one] }), /REVISION_CONFLICT/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mcp_write_audit WHERE user_id = ?').get(member.id).n, 10);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM mcp_write_receipts').all()).includes('Verse'));
});

test('a hidden source is absent from details and cannot authorize a retry', async t => {
  const { connect } = await fixture(t);
  const { call } = await connect(allScopes);
  const owner = User.create('Source owner', '!', 'user');
  const source = songs.createSong(owner, { content: '{title: Source}\n[C]Verse', visibility: 'public' });
  const { revision } = await call('get_song', { id: source.id });
  const args = { id: source.id, expected_revision: revision, idempotency_key: randomUUID(), content: '{title: My version}\n[D]Verse' };
  const copy = await call('create_song_version', args);
  songs.updateSong(owner, source.id, { visibility: 'private' });
  const detail = await call('get_song', { id: copy.id });
  assert.equal(detail.parent_id, null);
  assert.equal(detail.version_count, 1);
  await assert.rejects(call('create_song_version', args), /NOT_FOUND/);
});

test('setlist tools validate IDs and distinguish clearing the date from omitting it', async t => {
  const { connect } = await fixture(t);
  const { call } = await connect(allScopes);
  const created = await call('create_setlist', { name: ' Service ', event_date: '2028-02-29', idempotency_key: randomUUID() });
  const { id } = created;
  await assert.rejects(call('get_setlist', { id: String(id) }));
  const update = (list, patch) => call('update_setlist', { id, expected_revision: list.revision, idempotency_key: randomUUID(), ...patch });
  await assert.rejects(update(created, { event_date: '' }), /Invalid ISO date/);
  const renamed = await update(created, { name: ' Weekend ' });
  const list = await call('get_setlist', { id });
  assert.equal(list.name, 'Weekend');
  assert.equal(list.event_date, '2028-02-29');
  assert.equal(list.visibility, 'private');
  await update(renamed, { event_date: null });
  assert.equal((await call('get_setlist', { id })).event_date, null);
});
