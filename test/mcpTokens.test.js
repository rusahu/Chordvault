const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = randomUUID();
const { db } = require('../lib/db');
const { createAccounts, mountAccounts } = require('../lib/accounts');
const { createApp } = require('../lib/app');
const { createAuthRouter } = require('../routes/auth');
const { createSettingsRouter } = require('../routes/settings');
const { validateScopes, groups, actions } = require('../shared/mcpScopes.mjs');
const { verifyPersonalToken } = require('../lib/mcp/access');
const User = require('../lib/models/user');
const origin = 'http://localhost:43100';
test.after(() => db.close());

test('only nonempty, complete personal grants are valid', () => {
  for (let a = 0; a <= 3; a++) for (let b = 0; b <= 3; b++) {
    const scopes = groups.flatMap((group, i) => actions.slice(0, i ? b : a).map(action => group + ':' + action));
    assert.equal(validateScopes(scopes), a + b > 0);
  }
  for (const input of [null, 'songs:read', ['songs:read', 'songs:read'], ['songs:write'], ['songs:read', 'songs:publish'], ['admin:read']]) {
    assert.equal(validateScopes(input), false);
  }
});

test('scoped tokens are displayed once, bound to membership and revocable while off', async t => {
  const config = { secret: randomUUID() + randomUUID(), baseURL: origin, password: true, mcp: true };
  const accounts = await createAccounts(config);
  const app = createApp(app => {
    app.use('/api/auth', createAuthRouter());
    app.use('/api', createSettingsRouter());
  }, app => mountAccounts(app, accounts));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const call = (path, headers, method = 'GET', body) => fetch(base + path, {
    method, headers: { origin, 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body),
  });
  db.prepare("UPDATE settings SET value = '1' WHERE key = 'allow_registration'").run();
  async function register(username) {
    const response = await call('/auth/register', {}, 'POST', { username, email: username + '@example.com', password: randomUUID() });
    const { id, sessionId } = await response.json();
    return { id, headers: { cookie: response.headers.getSetCookie().map(value => value.split(';')[0]).join('; '), 'x-chordvault-session': sessionId } };
  }
  const owner = await register('owner');
  const other = await register('other');
  const path = '/settings/mcp-tokens';
  const create = values => call(path, owner.headers, 'POST', { name: 'test', scopes: ['songs:read'], ...values });
  assert.equal((await call(path, {})).status, 401);
  for (const values of [{ name: ' ' }, { name: 'a'.repeat(81) }, { scopes: [] }, { scopes: ['songs:write'] },
    { expires_in_days: 0 }, { expires_in_days: 1.5 }, { expires_in_days: null }, { expires_in_days: 36526 }, { expires_in_years: 101 }, { expires_in_months: -1 }, { expires_in_years: 0 },
    { never_expires: false }, { never_expires: true, expires_in_days: 1 }, { expires_in_months: 1, expires_in_years: 2 }]) {
    assert.equal((await create(values)).status, 400);
  }
  const response = await create({ name: 'a'.repeat(80), expires_in_days: 365 });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { secret, token } = await response.json();
  assert.ok(secret.startsWith('cv_pat_'));
  assert.deepEqual(token.scopes, ['songs:read']);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM apikey').all()).includes(secret));
  assert.equal((await call(path, { authorization: 'Bearer ' + secret })).status, 401);
  for (let i = 0; i < 12; i++) {
    const principal = await verifyPersonalToken(accounts, secret);
    assert.equal(principal.user.id, owner.id);
    assert.equal(principal.connectionId, token.id);
  }
  const mine = await (await call(path, owner.headers)).json();
  assert.equal(mine.tokens.length, 1);
  assert.ok(mine.tokens[0].last_used_at);
  assert.ok(!JSON.stringify(mine).includes(secret));
  assert.deepEqual((await (await call(path, other.headers)).json()).tokens, []);
  assert.equal((await call(path + '/' + token.id, other.headers, 'DELETE')).status, 404);
  config.mcp = false;
  assert.equal((await create({})).status, 403);
  assert.equal((await call(path + '/' + token.id, owner.headers, 'DELETE')).status, 200);
  config.mcp = true;
  assert.equal(await verifyPersonalToken(accounts, secret), null);
  await t.test('calendar durations and the default lifetime are applied by the server', async () => {
    const today = globalThis.Temporal.Now.plainDateISO('UTC');
    for (const [input, duration] of [[{}, { days: 90 }], [{ expires_in_months: 2 }, { months: 2 }], [{ expires_in_years: 3 }, { years: 3 }]]) {
      const result = await create(input);
      assert.equal(result.status, 201);
      const { token } = await result.json();
      assert.equal(token.expires_at.slice(0, 10), today.add(duration).toString());
    }
  });
  await t.test('a token without expiry is listed, usable and immediately revocable', async () => {
    const result = await create({ never_expires: true });
    assert.equal(result.status, 201);
    const { token, secret } = await result.json();
    assert.equal(token.expires_at, null);
    const list = await (await call(path, owner.headers)).json();
    assert.equal(list.tokens.find(item => item.id === token.id).expires_at, null);
    assert.equal((await verifyPersonalToken(accounts, secret)).user.id, owner.id);
    assert.equal((await call(path + '/' + token.id, owner.headers, 'DELETE')).status, 200);
    assert.equal(await verifyPersonalToken(accounts, secret), null);
  });
  const second = await (await create({ name: 'x'.repeat(33), expires_in_days: 1 })).json();
  User.updateDisabled(owner.id, true);
  User.updateDisabled(owner.id, false);
  assert.equal(await verifyPersonalToken(accounts, second.secret), null);
  assert.equal((await call(path, owner.headers)).status, 401);
});
