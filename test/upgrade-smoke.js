/* global navigator, localStorage, indexedDB */
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { mkdtempSync, rmSync } = require('node:fs');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function freePort() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function stop(server) {
  if (!server || server.exitCode !== null) return;
  server.kill();
  await once(server, 'exit');
}

async function login(page, credentials) {
  await page.getByLabel('Username', { exact: true }).fill(credentials.username);
  await page.getByLabel('Password', { exact: true }).fill(credentials.password);
  await page.locator('#auth-submit').click();
}

async function run() {
  assert.ok(process.env.CV_V1_ROOT, 'Set CV_V1_ROOT to a built v1.37.1 checkout');
  const previous = resolve(process.env.CV_V1_ROOT);
  assert.equal(require(join(previous, 'package.json')).version, '1.37.1');
  const current = resolve(__dirname, '..');
  const dir = mkdtempSync(join(tmpdir(), 'cv-upgrade-'));
  const port = await freePort();
  const base = 'http://127.0.0.1:' + port;
  const credentials = { username: 'Library owner', password: randomUUID() };
  const env = {
    NODE_ENV: 'test', BIND_HOST: '127.0.0.1', PORT: String(port), DB_PATH: join(dir, 'upgrade.db'),
    JWT_SECRET: randomUUID(), BETTER_AUTH_SECRET: randomUUID(), BETTER_AUTH_URL: base,
  };
  let server, context;
  async function start(root) {
    server = spawn(process.execPath, [join(root, 'server.js')], { env, cwd: dir, stdio: 'ignore' });
    for (let i = 0; i < 80; i++) {
      assert.equal(server.exitCode, null, 'Fixture server exited before startup');
      try { if ((await fetch(base + '/api/auth/config')).ok) return; } catch { /* starting */ }
      await sleep(100);
    }
    assert.fail('Fixture server did not start');
  }
  const open = () => chromium.launchPersistentContext(join(dir, 'browser'), { channel: process.env.PLAYWRIGHT_CHANNEL });
  try {
    await start(previous);
    const post = async (path, input, token) => {
      const response = await fetch(base + '/api/' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: JSON.stringify(input),
      });
      assert.equal(response.status, 200, path);
      return response.json();
    };
    const owner = await post('auth/register', credentials);
    const song = await post('songs', { content: '{title: Private rehearsal}\n[C]Practice', visibility: 'private' }, owner.token);
    const list = await post('setlists', { name: 'Sunday rehearsal', visibility: 'private' }, owner.token);
    await post('setlists/' + list.id + '/songs', { song_id: song.id, target_key: 'D' }, owner.token);
    context = await open();
    let page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(base + '/#auth');
    await login(page, credentials);
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
    await page.getByRole('switch', { name: 'Keep my library offline' }).click();
    await page.getByText(/Last downloaded/).waitFor();
    assert.ok(await page.evaluate(() => !!JSON.parse(localStorage.cv_user).token));
    await context.close();
    await stop(server);
    server = null;
    context = await open();
    await context.setOffline(true);
    page = await context.newPage();
    page.setDefaultTimeout(12000);
    const readSong = async () => {
      await page.goto(base + '/#song/' + song.id);
      await page.getByRole('heading', { name: 'Private rehearsal', exact: true }).waitFor();
    };
    await readSong();
    console.log('v1 offline cold start passed');
    await start(current);
    page.on('response', response => {
      if (response.url().includes('/api/')) console.log('Upgrade request', new URL(response.url()).pathname, response.status());
    });
    await context.setOffline(false);
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.getByRole('button', { name: 'Reload', exact: true }).click();
    await page.waitForLoadState('domcontentloaded');
    await page.getByText('Finish upgrading your account').waitFor().catch(async error => {
      console.log('Stored account fields', await page.evaluate(() => Object.keys(JSON.parse(localStorage.cv_user || '{}'))));
      throw error;
    });
    assert.ok(await page.evaluate(() => !('token' in JSON.parse(localStorage.cv_user))));
    await context.setOffline(true);
    await page.reload();
    await readSong();
    assert.ok(await page.evaluate(() => new Promise(resolve => {
      const open = indexedDB.open('chordvault-offline');
      open.onsuccess = () => {
        const request = open.result.transaction('setlists').objectStore('setlists').get(1);
        request.onsuccess = () => { resolve(request.result?.name === 'Sunday rehearsal'); open.result.close(); };
      };
    })));
    console.log('v2 offline cold start preserved the library and removed the v1 JWT');
    await context.setOffline(false);
    await page.getByRole('link', { name: 'Sign in' }).click();
    await login(page, credentials);
    await page.getByLabel('Email', { exact: true }).fill('owner@example.com');
    await page.getByRole('button', { name: 'Finish upgrade' }).click();
    await page.getByText('Finish upgrading your account').waitFor({ state: 'hidden' });
    const session = await context.request.get(base + '/api/auth/session');
    assert.equal(session.status(), 200);
    const account = await session.json();
    assert.equal(account.id, owner.id);
    assert.equal(account.role, 'owner');
    await context.setOffline(true);
    await readSong();
    console.log('v2 enrollment retained owner access and the original private download');
  } finally {
    await context?.close();
    await stop(server);
    rmSync(dir, { recursive: true, force: true });
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
