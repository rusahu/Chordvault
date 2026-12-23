const { test, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = randomUUID();
const { db } = require('../lib/db');
const { createApp } = require('../lib/app');
const { createAccounts, mountAccounts } = require('../lib/accounts');
const { createAuthRouter } = require('../routes/auth');
const { requireAuth, hashPassword } = require('../lib/auth');
const User = require('../lib/models/user');
const baseURL = 'http://localhost:43100';
const secret = randomUUID() + randomUUID();
const google = { clientId: 'fixture', clientSecret: randomUUID() };
after(() => db.close());
afterEach(() => { for (const row of db.prepare('SELECT id FROM users').all()) User.delete(row.id); });

async function setup(t, config = {}) {
  const accounts = await createAccounts({ baseURL, secret, password: true, ...config });
  const app = createApp(router => {
    router.use('/api/auth', createAuthRouter());
    router.get('/api/private', requireAuth, (req, res) => res.json(req.user));
    router.post('/api/private', requireAuth, (_req, res) => res.sendStatus(204));
  }, router => mountAccounts(router, accounts));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (path, { body, cookie = '', headers = {} } = {}) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'manual',
      headers: { cookie, origin: baseURL, 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    });
  return { accounts, request };
}

const cookies = response => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
async function legacy(username) {
  const password = randomUUID();
  const { id } = User.create(username, await hashPassword(password), 'user');
  return { id, username, password };
}

test('legacy membership requires proof, enrolls once and rejects stale browser writes', async t => {
  const { request } = await setup(t);
  const { id, username, password } = await legacy('Same Name 團');
  const body = { username, password };
  assert.equal((await request('auth/login', { body: { username, password: 'wrong' } })).status, 401);
  const start = await request('auth/login', { body });
  assert.equal(start.status, 200);
  assert.equal((await start.json()).enrollment, true);
  const enrollment = { email: 'member@example.com', password };
  assert.equal((await request('auth/enroll', { body: enrollment })).status, 403);
  const proof = cookies(start);
  const finish = await request('auth/enroll', { cookie: proof, body: enrollment });
  assert.equal(finish.status, 200);
  assert.ok(finish.headers.getSetCookie().some(value => /HttpOnly/i.test(value)));
  const member = await finish.json();
  assert.equal(member.id, id);
  assert.ok(member.sessionId && !member.token);
  assert.equal(User.getFullById(id).password_hash, '!');
  assert.equal((await request('auth/enroll', { cookie: proof, body: enrollment })).status, 403);
  const cookie = cookies(finish);
  assert.equal((await request('private', { cookie })).status, 200);
  assert.equal((await request('private', { headers: { authorization: 'Bearer invalid' } })).status, 401);
  assert.equal((await request('private', { cookie, headers: { authorization: 'Bearer cv_pat_invalid' } })).status, 401);
  const legacyRequest = await request('private', { cookie, headers: { authorization: 'Bearer old.header.signature' } });
  assert.equal(legacyRequest.status, 409);
  assert.equal((await legacyRequest.json()).code, 'UPGRADE_REQUIRED');
  const headers = { 'x-chordvault-session': member.sessionId };
  assert.equal((await request('private', { cookie, body: {}, headers })).status, 204);
  assert.equal((await request('private', { cookie, body: {}, headers: { ...headers, origin: 'https://other.invalid' } })).status, 403);
  const next = await request('auth/login', { body });
  assert.equal(next.status, 200);
  assert.equal((await request('private', { cookie: cookies(next), body: {}, headers })).status, 409);
  assert.equal((await request('auth/sign-up/email', { body })).status, 404);
  assert.equal((await request('auth/logout', { cookie, body: {}, headers })).status, 200);
  assert.equal((await request('private', { cookie })).status, 401);
});

test('direct Google login before enrollment explains linking without creating an account', async t => {
  const { request, accounts } = await setup(t, { google, logger: { disabled: true } });
  const provider = accounts.context.socialProviders[0];
  t.mock.method(provider, 'validateAuthorizationCode', async () => ({ accessToken: randomUUID() }));
  t.mock.method(provider, 'getUserInfo', async () => ({
    user: { email: 'unlinked@example.com', emailVerified: true, name: 'Singer' }, data: { sub: 'unlinked' },
  }));
  const attempt = async outcome => {
    const start = await request('auth/google', { body: { intent: 'login' } });
    const state = new URL((await start.json()).url).searchParams.get('state');
    const path = 'auth/callback/google?' + new URLSearchParams({ state, ...outcome });
    const result = await request(path, { cookie: cookies(start) });
    assert.equal(result.status, 302);
    return result.headers.get('location');
  };
  assert.equal(await attempt({ code: 'fixture' }), '/?signin=unlinked#auth');
  assert.equal(await attempt({ error: 'access_denied' }), '/?signin=cancelled#auth');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM user').get().n, 0);
  assert.equal(User.count().count, 0);
});

test('a Google callback is bound to the initiating browser, membership and current eligibility', async t => {
  const { request, accounts } = await setup(t, { google });
  const [provider] = (await accounts.auth.$context).socialProviders;
  let subject = 'first';
  t.mock.method(provider, 'validateAuthorizationCode', async () => ({ accessToken: randomUUID() }));
  t.mock.method(provider, 'getUserInfo', async () => ({
    user: { email: subject + '@example.com', emailVerified: true, name: 'Google name' }, data: { sub: subject },
  }));
  const start = async member => {
    const login = await request('auth/login', { body: member });
    const proof = cookies(login);
    const response = await request('auth/google', { body: { intent: 'enroll' }, cookie: proof });
    assert.equal(response.status, 200);
    const state = new URL((await response.json()).url).searchParams.get('state');
    return { path: 'auth/callback/google?code=fixture&state=' + encodeURIComponent(state), cookie: proof + '; ' + cookies(response) };
  };
  const member = await legacy('Google singer');
  const { path, cookie } = await start(member);
  assert.equal((await request(path)).status, 403);
  const result = await request(path, { cookie });
  assert.equal(result.status, 302);
  assert.equal((await request(path, { cookie })).status, 403);
  const session = await request('auth/session', { cookie: cookies(result) });
  assert.equal(session.status, 200);
  assert.equal((await session.json()).id, member.id);
  assert.equal(User.getFullById(member.id).password_hash, '!');
  assert.equal((await (await request('auth/login', { body: member })).json()).id, member.id);
  const other = await legacy('Other singer');
  const competing = await start(other);
  assert.equal((await request(competing.path, competing)).status, 403);
  assert.notEqual(User.getFullById(other.id).password_hash, '!');
  subject = 'second';
  const disabled = await start(other);
  User.updateDisabled(other.id, true);
  assert.equal((await request(disabled.path, disabled)).status, 403);
  assert.notEqual(User.getFullById(other.id).password_hash, '!');
});

test('a password member can explicitly link only their verified Google address and must then sign in again', async t => {
  const { request, accounts } = await setup(t, { google });
  const member = await legacy('Pianist');
  const proof = await request('auth/login', { body: member });
  const email = 'pianist@example.com';
  const registered = await request('auth/enroll', { cookie: cookies(proof), body: { email, password: member.password } });
  const cookie = cookies(registered);
  const headers = { 'x-chordvault-session': (await registered.json()).sessionId };
  const provider = accounts.context.socialProviders[0];
  let googleEmail = 'other@example.com';
  let verified = true;
  t.mock.method(provider, 'validateAuthorizationCode', async () => ({ accessToken: randomUUID() }));
  t.mock.method(provider, 'getUserInfo', async () => ({
    user: { email: googleEmail, emailVerified: verified, name: 'Pianist' }, data: { sub: 'pianist-google' },
  }));
  const callback = async (link = true) => {
    const start = await request(link ? 'auth/link-google' : 'auth/google', link
      ? { body: {}, headers, cookie } : { body: { intent: 'login' } });
    assert.equal(start.status, 200);
    const state = new URL((await start.json()).url).searchParams.get('state');
    const path = 'auth/callback/google?code=fixture&state=' + encodeURIComponent(state);
    return request(path, { cookie: (link ? cookie + '; ' : '') + cookies(start) });
  };
  const pending = accounts.memberships.pending();
  const identity = accounts.memberships.byMember(member.id).identity;
  assert.equal((await callback()).headers.get('location'), '/?signin=failed#auth');
  assert.equal(accounts.memberships.hasGoogle(identity), false);
  googleEmail = email;
  verified = false;
  assert.equal((await callback()).headers.get('location'), '/?signin=failed#auth');
  assert.equal(accounts.memberships.hasGoogle(identity), false);
  verified = true;
  assert.equal((await callback()).headers.get('location'), '/#settings');
  assert.equal(accounts.memberships.hasGoogle(identity), true);
  assert.equal(accounts.memberships.pending(), pending);
  await assert.rejects(createAccounts({ baseURL, secret, password: false, google }), /Complete Google sign-in/);
  const fresh = await callback(false);
  const session = await request('auth/session', { cookie: cookies(fresh) });
  assert.equal((await session.json()).id, member.id);
  assert.equal(accounts.memberships.pending(), pending - 1);
  const cutover = await setup(t, { google, password: false });
  assert.equal((await cutover.request('auth/login', { body: member })).status, 403);
  assert.equal((await cutover.request('auth/register', { body: member })).status, 403);
  assert.equal((await cutover.request('auth/session', { cookie: cookies(fresh) })).status, 200);
  const recovery = await setup(t, { google });
  assert.equal((await (await recovery.request('auth/login', { body: member })).json()).id, member.id);
});
