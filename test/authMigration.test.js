const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const Database = require('better-sqlite3');
const { getMigrations } = require('better-auth/db/migration');

const directory = mkdtempSync(join(tmpdir(), 'chordvault-auth-'));
process.env.DB_PATH = join(directory, 'library.db');
process.env.JWT_SECRET = randomUUID();
const Setlist = require('../lib/models/setlist');
const { encryptApiKey, decryptApiKey } = require('../lib/geminiKey');
const { db } = require('../lib/db');
const User = require('../lib/models/user');
const { createIdentityProvider } = require('../lib/betterAuth');
const { hashPassword } = require('../lib/auth');
const { createClaimStore } = require('./helpers/legacyClaim');
const baseURL = 'http://localhost:43100';
const config = { baseURL, secret: randomUUID() + randomUUID(), mcp: true, logger: { disabled: true } };
after(() => {
  db.close();
  rmSync(directory, { recursive: true, force: true });
});

async function seedMember(username, role, language) {
  const password = randomUUID();
  const { id } = User.create(username, await hashPassword(password), role);
  const apiKey = randomUUID();
  User.updateGeminiApiKey(id, encryptApiKey(apiKey));
  User.updatePreferredLanguages(id, JSON.stringify([language]));
  const song = db.prepare("INSERT INTO songs(user_id, title, content, visibility) VALUES (?, ?, '[C]', 'private')")
    .run(id, username).lastInsertRowid;
  const list = Setlist.create(id, username, 'private', null).lastInsertRowid;
  for (const targetKey of ['D', 'F']) Setlist.addSongEntry(list, song, { targetKey, nashville: 0 });
  return { id, username, password, apiKey };
}

function librarySnapshot(database) {
  return {
    members: database.prepare('SELECT id, username, role, disabled, preferred_languages FROM users ORDER BY id').all(),
    songs: database.prepare('SELECT id, user_id, title, content, visibility FROM songs ORDER BY id').all(),
    lists: database.prepare('SELECT id, user_id, name, visibility FROM setlists ORDER BY id').all(),
    entries: database.prepare('SELECT * FROM setlist_songs ORDER BY id').all(),
  };
}

async function linkSampleMember(t, database, claims, member) {
  const { id, username, password } = member;
  const email = 'member-' + id + '@example.com';
  const auth = await simulatedGoogle(t, email, 'google-' + id, { database });
  const proof = await claims.begin(username, password);
  assert.ok(proof);
  const headers = { origin: baseURL, cookie: cookies(await googleCallback(auth)) };
  const { user } = await auth.api.getSession({ headers });
  assert.equal(user.email, email);
  await auth.api.setPassword({ headers, body: { newPassword: password } });
  const login = await auth.api.signInEmail({ body: { email, password } });
  assert.equal(login.user.id, user.id);
  assert.equal(claims.finish(proof, user), true);
  assert.equal(await claims.begin(username, password), null);
  return user.id;
}

test('two independent upgrades keep both libraries and encrypted settings after reopen', async t => {
  const members = [await seedMember('Worship 團', 'owner', 'en'), await seedMember('worship 團', 'user', 'zh')];
  const disabled = User.create('Disabled', await hashPassword('disabled-password'), 'user');
  User.updateDisabled(disabled.id, true);
  const original = librarySnapshot(db);
  assert.equal(db.pragma('table_info(users)').some(column => column.name === 'email'), false);
  for (const run of [1, 2]) {
    const file = join(directory, 'rehearsal-' + run + '.db');
    await db.backup(file);
    const copy = new Database(file);
    const identities = new Map();
    try {
      await createIdentityProvider(copy, config);
      const claims = createClaimStore(copy);
      assert.equal(await claims.begin('Disabled', 'disabled-password'), null);
      for (const member of members) identities.set(member.id, await linkSampleMember(t, copy, claims, member));
      assert.equal(new Set(identities.values()).size, members.length);
    } finally {
      copy.close();
    }
    const reopened = new Database(file);
    try {
      const auth = await createIdentityProvider(reopened, config);
      const claims = createClaimStore(reopened);
      assert.deepEqual(librarySnapshot(reopened), original);
      assert.deepEqual(reopened.pragma('foreign_key_check'), []);
      assert.equal(claims.resolve(disabled.id), undefined);
      for (const { id, password, apiKey } of members) {
        const email = 'member-' + id + '@example.com';
        const { user } = await auth.api.signInEmail({ body: { email, password } });
        assert.equal(user.id, identities.get(id));
        const google = await simulatedGoogle(t, email, 'google-' + id, { database: reopened });
        const cookie = cookies(await googleCallback(google));
        const session = await google.api.getSession({ headers: { cookie } });
        assert.equal(session.user.id, user.id);
        assert.equal(claims.resolve(id), user.id);
        const stored = reopened.prepare('SELECT gemini_api_key FROM users WHERE id = ?').get(id);
        assert.ok(decryptApiKey(stored.gemini_api_key) === apiKey);
      }
    } finally {
      reopened.close();
    }
  }
});

test('Better Auth upgrades a v1 library and reopens without changing ownership or duplicating schema', async t => {
  const owner = User.create('Test User圖', 'legacy', 'owner');
  db.prepare("INSERT INTO songs(user_id, title, content) VALUES (?, 'Existing', '[C]')").run(owner.id);
  const auth = await createIdentityProvider(db, config);
  const password = randomUUID();
  const signup = await auth.api.signUpEmail({
    body: { name: 'Owner', email: 'owner@example.com', username: 'Test User圖', password },
    asResponse: true,
  });
  assert.equal(signup.status, 200);
  const { user } = await signup.json();
  const headers = { cookie: cookies(signup), origin: baseURL };
  const key = await auth.api.createApiKey({ body: {
    userId: user.id, name: 'a'.repeat(80), expiresIn: 90 * 86400, permissions: { songs: ['read'] },
  } });
  assert.ok(key.key.startsWith('cv_pat_'));
  const reopened = new Database(process.env.DB_PATH);
  t.after(() => reopened.close());
  const next = await createIdentityProvider(reopened, config);
  const pending = await getMigrations(next.options);
  assert.deepEqual([pending.toBeCreated, pending.toBeAdded, pending.toBeAddedIndexes], [[], [], []]);
  assert.deepEqual(reopened.pragma('foreign_key_check'), []);
  assert.equal(reopened.prepare('SELECT user_id FROM songs WHERE title = ?').get('Existing').user_id, owner.id);
  assert.equal((await next.api.getSession({ headers })).user.id, user.id);
  const verify = async action => (await next.api.verifyApiKey({
    body: { key: key.key, permissions: { songs: [action] } },
  })).valid;
  for (let i = 0; i < 12; i++) assert.ok(await verify('read'));
  assert.equal(await verify('write'), false);
  assert.equal(await next.api.getSession({ headers: { 'x-api-key': key.key } }), null);
  await next.api.deleteApiKey({ headers, body: { keyId: key.id } });
  assert.equal(await verify('read'), false);
});

test('Google login remains available without MCP and sends only identity scopes', async () => {
  const google = { clientId: 'development', clientSecret: randomUUID() };
  const auth = await createIdentityProvider(db, { ...config, google, mcp: false });
  assert.equal(auth.api.oauth2Authorize, undefined);
  assert.equal(auth.api.createApiKey, undefined);
  const login = await auth.api.signInSocial({ body: { provider: 'google', callbackURL: '/' } });
  const params = new URL(login.url).searchParams;
  assert.equal(params.get('redirect_uri'), baseURL + '/api/auth/callback/google');
  assert.deepEqual(params.get('scope').split(' ').sort(), ['email', 'openid', 'profile']);
});

function cookies(response) {
  return response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
}

async function googleCallback(auth, cancelled = false, linkingCookie = '') {
  const headers = { origin: baseURL, cookie: linkingCookie };
  const start = linkingCookie ? auth.api.linkSocialAccount : auth.api.signInSocial;
  const login = await start({
    headers, asResponse: true,
    body: { provider: 'google', callbackURL: baseURL + '/finish', requestSignUp: true },
  });
  const state = new URL((await login.json()).url).searchParams.get('state');
  const params = new URLSearchParams({ state, ...(cancelled ? { error: 'access_denied' } : { code: 'stub-code' }) });
  return auth.handler(new globalThis.Request(baseURL + '/api/auth/callback/google?' + params, {
    headers: { cookie: [cookies(login), linkingCookie].filter(Boolean).join('; ') },
  }));
}

async function simulatedGoogle(t, email, sub, { mcp = false, database = db } = {}) {
  const google = { clientId: 'local', clientSecret: randomUUID() };
  const auth = await createIdentityProvider(database, { ...config, google, mcp });
  const [provider] = (await auth.$context).socialProviders;
  t.mock.method(provider, 'validateAuthorizationCode', async () => ({ accessToken: randomUUID() }));
  t.mock.method(provider, 'getUserInfo', async () => ({
    user: { email, emailVerified: true, name: 'Member' }, data: { sub },
  }));
  return auth;
}

test('a signed-in password user can explicitly link Google and sign back into the same identity', async t => {
  const email = 'linked@example.com';
  const auth = await simulatedGoogle(t, email, 'second-google-subject');
  const signup = await auth.api.signUpEmail({
    body: { name: 'Linked', username: 'Linked', email, password: randomUUID() }, asResponse: true,
  });
  const original = (await signup.json()).user;
  const link = await googleCallback(auth, false, cookies(signup));
  assert.equal(link.headers.get('location'), baseURL + '/finish');
  const unverified = await googleCallback(auth);
  assert.equal(new URL(unverified.headers.get('location')).searchParams.get('error'), 'email_not_verified');
  const { createEmailVerificationToken } = require('better-auth/api');
  const token = await createEmailVerificationToken(config.secret, email, undefined, 300, { userId: original.id });
  await auth.api.verifyEmail({ query: { token } });
  const login = await googleCallback(auth);
  const session = await auth.api.getSession({ headers: { cookie: cookies(login) } });
  assert.equal(session.user.id, original.id);
});

test('Google callbacks cannot claim a library without the matching one-use legacy proof', async t => {
  const auth = await simulatedGoogle(t, 'verified@example.com', 'test-google-subject');
  const password = randomUUID();
  const member = User.create('Member', await hashPassword(password), 'user');
  const claims = createClaimStore(db);
  assert.equal(await claims.begin('Member', 'wrong'), null);
  const proof = await claims.begin('Member', password);
  const denied = await googleCallback(auth, true);
  assert.equal(new URL(denied.headers.get('location')).searchParams.get('error'), 'access_denied');
  assert.equal(claims.resolve(member.id), undefined);
  const callback = await googleCallback(auth);
  assert.equal(callback.headers.get('location'), baseURL + '/finish');
  const session = await auth.api.getSession({ headers: { cookie: cookies(callback) } });
  assert.ok(session.user.emailVerified);
  assert.equal(claims.resolve(member.id), undefined);
  assert.equal(claims.finish(randomUUID(), session.user), false);
  assert.equal(claims.finish(proof, { ...session.user, emailVerified: false }), false);
  assert.equal(claims.finish(proof, session.user), true);
  assert.equal(claims.resolve(member.id), session.user.id);
  assert.equal(claims.finish(proof, session.user), false);
  const other = User.create('Other', await hashPassword(password), 'user');
  assert.equal(claims.finish(await claims.begin('Other', password), session.user), false);
  assert.equal(claims.resolve(other.id), undefined);
});

test('a Google session requires a current ChordVault membership before reaching protected routes', async t => {
  const { createApp } = require('../lib/app');
  const { createAuthRouter } = require('../routes/auth');
  const { createSettingsRouter } = require('../routes/settings');
  const { createSongsRouter } = require('../routes/songs');
  const { createAuthHandler } = require('../lib/betterAuth');
  const auth = await simulatedGoogle(t, 'new@example.com', 'unmapped-subject', { mcp: true });
  const cookie = cookies(await googleCallback(auth));
  const session = await auth.api.getSession({ headers: { cookie } });
  const claims = createClaimStore(db);
  const password = randomUUID();
  const member = User.create('Pending', await hashPassword(password), 'user');
  const app = createApp(router => {
    router.use('/api', createAuthRouter(), createSettingsRouter(), createSongsRouter());
  }, router => {
    router.use('/api', claims.requireMember(auth));
    router.post('/api/auth/oauth2/consent', createAuthHandler(auth));
    router.get('/api/me', (req, res) => res.json(req.user));
  });
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await require('node:events').once(server, 'listening');
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/';
  const request = (path, method = 'GET') => fetch(endpoint + path, { method, headers: { cookie } });
  assert.equal((await fetch(endpoint + 'me')).status, 401);
  assert.equal((await request('songs')).status, 403);
  assert.equal((await request('settings/gemini-key')).status, 403);
  assert.equal((await request('register', 'POST')).status, 403);
  assert.equal((await request('auth/oauth2/consent', 'POST')).status, 403);
  assert.equal(claims.finish(await claims.begin('Pending', password), session.user), true);
  assert.deepEqual(await (await request('me')).json(), { id: member.id, username: 'Pending', role: 'user' });
  User.updateDisabled(member.id, true);
  assert.equal((await request('me')).status, 403);
});

test('a chosen display name wins without changing the existing username or exposing an email', () => {
  const { displayName } = require('../lib/displayName');
  const legacy = { username: 'legacyUser', googleName: 'Google Name', email: 'private@example.com' };
  assert.equal(displayName({ ...legacy, displayName: '  My Name  ' }), 'My Name');
  assert.equal(displayName({ ...legacy, displayName: '  ' }), 'legacyUser');
  assert.equal(displayName({ googleName: 'Google Name' }), 'Google Name');
  assert.equal(displayName({ email: legacy.email }), null);
  assert.equal(displayName({ googleName: legacy.email, email: legacy.email }), null);
  assert.equal(legacy.username, 'legacyUser');
});
