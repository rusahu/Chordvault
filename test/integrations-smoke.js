/* global indexedDB */
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { Client, StreamableHTTPClientTransport } = require('@modelcontextprotocol/client');
const { launchBrowser, newAppContext } = require('../scripts/lib/browser.mjs');
const { signIn } = require('../scripts/lib/session.mjs');
const { allScopes } = require('../shared/mcpScopes.mjs');

process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = randomUUID();
process.env.DEMO_MODE = 'false';
const { createApplication } = require('../server');
const { db } = require('../lib/db');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const credentials = { username: 'Musician', email: 'owner@example.com', password: randomUUID() };
let step = 'startup';

async function checkSettings(browser, base) {
  step = 'register test account';
  const response = await fetch(base + '/api/auth/register', {
    method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify(credentials),
  });
  assert.equal(response.status, 200);
  const account = await signIn(base, credentials);
  const context = await newAppContext(browser, { account });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  step = 'create personal token';
  await page.goto(base + '/#settings');
  await page.getByLabel('Token name').fill('Practice');
  await button(page, 'Create token').click();
  const field = page.getByLabel('Personal access token', { exact: true });
  const token = await field.inputValue();
  assert.ok(token.startsWith('cv_pat_'));
  await button(page, 'Done').click();
  await field.waitFor({ state: 'detached' });
  await page.reload();
  await button(page, 'Revoke').waitFor();
  assert.equal(await field.count(), 0);
  step = 'read-only SDK discovery';
  const url = new URL('/mcp', base);
  const headers = { authorization: 'Bearer ' + token };
  const client = new Client({ name: 'smoke', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
    const { tools } = await client.listTools();
    assert.equal(tools.length, 6);
    assert.ok(tools.every(tool => tool.annotations.readOnlyHint));
    await assert.rejects(client.callTool({ name: 'create_song', arguments: { idempotency_key: randomUUID(), content: '[C]Test' } }),
      { name: 'ProtocolError' });
  } finally { await client.close(); }
  step = 'revoke personal token';
  await button(page, 'Revoke').click();
  await button(page, 'Confirm revoke').click();
  await button(page, 'Revoke').waitFor({ state: 'detached' });
  assert.equal((await fetch(url, { method: 'POST', headers })).status, 401);
  await checkWrite(page, url);
  step = 'OAuth settings before registration';
  await page.getByRole('heading', { name: 'OAuth', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Personal access tokens' }).waitFor();
  await page.getByText(/No apps connected/).waitFor();
  await context.close();
}

async function checkWrite(page, url) {
  step = 'create private writer';
  await page.getByLabel('Token name').fill('Writer');
  await page.getByLabel('Expiration unit').selectOption('never');
  assert.equal(await page.getByLabel('Duration', { exact: true }).count(), 0);
  for (const label of ['Write songs', 'Write setlists']) await page.getByLabel(label).check();
  await button(page, 'Create token').click();
  const token = await page.getByLabel('Personal access token', { exact: true }).inputValue();
  await button(page, 'Done').click();
  await page.getByText(/Never expires/).waitFor();
  const client = new Client({ name: 'writer', version: '1' });
  const call = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError);
    return result.structuredContent;
  };
  try {
    await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: 'Bearer ' + token } } }));
    step = 'create and search a private song';
    const song = await call('create_song', { content: '{title: Practice 恩典}\n{key: C}\n[C]Verse', idempotency_key: randomUUID() });
    assert.equal((await call('search_songs', { q: '恩典' })).songs[0].id, song.id);
    step = 'save and open a private setlist';
    const list = await call('create_setlist', { name: 'Practice set', idempotency_key: randomUUID(), entries: [{ song_id: song.id, target_key: 'G' }] });
    assert.equal(list.visibility, 'private');
    await page.goto(url.origin + '/#setlist/' + list.id);
    await page.locator('.setlist-song-item').filter({ hasText: 'Practice 恩典' }).waitFor();
    step = 'refresh external edits in the offline library';
    await page.goto(url.origin + '/#settings');
    await page.getByRole('switch', { name: 'Keep my library offline' }).click();
    await page.getByText(/Last downloaded/).waitFor({ timeout: 60000 });
    await call('update_song', { id: song.id, expected_revision: song.revision, idempotency_key: randomUUID(),
      content: '{title: Updated 恩典}\n{key: C}\n[C]Revised' });
    await call('update_setlist_entry', { setlist_id: list.id, entry_id: list.entry_ids[0], expected_revision: list.revision,
      idempotency_key: randomUUID(), target_key: 'A' });
    const refreshed = page.waitForResponse(r => r.url().endsWith('/api/offline-library') && r.status() === 200);
    await button(page, 'Refresh now').click();
    await refreshed;
    await page.waitForFunction(id => new Promise(resolve => {
      const open = indexedDB.open('chordvault-offline');
      open.onsuccess = () => {
        const library = open.result;
        const request = library.transaction('setlists').objectStore('setlists').get(id);
        request.onsuccess = () => {
          const entry = request.result?.entries?.[0];
          resolve(entry?.title === 'Updated 恩典' && entry?.target_key === 'A');
          library.close();
        };
      };
    }), list.id, { timeout: 8000 });
  } finally { await client.close(); }
  await button(page, 'Revoke').click();
  await button(page, 'Confirm revoke').click();
  await button(page, 'Revoke').waitFor({ state: 'detached' });
  assert.equal((await fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token } })).status, 401);
}

async function checkConsent(browser, base) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const redirect_uri = 'https://assistant.example.org/callback';
  await context.route('**/*', route => new URL(route.request().url()).origin === base
    ? route.continue() : route.fulfill({ contentType: 'text/plain', body: 'Intercepted locally' }));
  const metadata = await (await fetch(base + '/.well-known/oauth-authorization-server/api/auth')).json();
  step = 'dynamic registration';
  const registration = await fetch(metadata.registration_endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Practice assistant', redirect_uris: [redirect_uri], token_endpoint_auth_method: 'none' }),
  });
  assert.equal(registration.status, 201);
  const { client_id } = await registration.json();
  for (const choice of ['decline', 'once', 'continued']) {
    const accept = choice !== 'decline';
    const keep = choice === 'continued';
    step = accept ? 'approve read access' : 'resume signed-out authorization';
    const state = randomUUID();
    const verifier = randomBytes(48).toString('base64url');
    const query = new URLSearchParams({
      response_type: 'code', client_id, redirect_uri, state, resource: base + '/mcp',
      scope: [...allScopes, 'offline_access'].join(' '), code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    });
    await page.goto(metadata.authorization_endpoint + '?' + query);
    if (!accept) {
      await page.locator('#auth-user').fill(credentials.username);
      await page.locator('input[autocomplete="current-password"]').fill(credentials.password);
      await page.locator('#auth-submit').click();
    }
    step = accept ? 'approve permissions' : 'decline permissions';
    await page.getByRole('heading', { name: 'Connect Practice assistant?' }).waitFor();
    await page.getByText('https://assistant.example.org', { exact: true }).waitFor();
    await page.getByText(credentials.username, { exact: true }).waitFor();
    const renewal = page.getByRole('checkbox', { name: /Stay connected until I disconnect/ });
    assert.equal(await renewal.isChecked(), false);
    if (keep) await renewal.check();
    await button(page, accept ? 'Allow' : 'Cancel').click();
    await page.waitForURL(redirect_uri + '?**');
    const result = new URL(page.url()).searchParams;
    assert.ok(result.get('state') === state);
    if (!accept) assert.equal(result.get('error'), 'access_denied');
    else {
      step = 'exchange read-only authorization';
      const tokens = await (await fetch(metadata.token_endpoint, {
        method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: result.get('code'),
          client_id, redirect_uri, code_verifier: verifier, resource: base + '/mcp' }),
      })).json();
      assert.ok(tokens.access_token);
      assert.equal(Boolean(tokens.refresh_token), keep);
      const expected = keep ? ['offline_access', 'setlists:read', 'songs:read'] : ['setlists:read', 'songs:read'];
      assert.deepEqual(tokens.scope.split(' ').sort(), expected);
    }
  }
  await context.close();
}

async function run() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser, handler;
  try {
    const { app, mcp } = await createApplication({ baseURL: base, password: true, mcp: true, secret: randomUUID() + randomUUID(), logger: { disabled: true } });
    handler = mcp;
    server.on('request', app);
    browser = await launchBrowser();
    await checkSettings(browser, base);
    await checkConsent(browser, base);
    console.log('Read-only denial, private song and setlist writes, revocation, login, cancellation and scoped approval passed.');
  } finally {
    await browser?.close();
    await handler?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
  }
}

run().catch(error => {
  // Playwright error messages can include OAuth queries or form values.
  console.error('Integration smoke failed during', step, error.name, error.stack?.match(/integrations-smoke.js:\d+/)?.[0]);
  process.exitCode = 1;
});
