const test = require('node:test');
const assert = require('node:assert/strict');
const { db, user, serve } = require('./helpers/app');
const { createAuthRouter } = require('../routes/auth');
const { createAdminRouter } = require('../routes/admin');
const admin = user('auth-routes-admin', 'admin');
test.after(() => db.close());
db.prepare("UPDATE settings SET value = '1' WHERE key = 'allow_registration'").run();

const mount = app => {
  app.use('/api/auth', createAuthRouter());
  app.use('/api', createAdminRouter());
};
test('registration, login and invitation return cookie sessions without bearer secrets', async t => {
  const request = await serve(t, mount);
  const singer = { username: ' singer ', password: 'secret1', email: 'singer@example.com' };
  const { code } = await (await request('/api/admin/invites', { ...admin, method: 'POST' })).json();
  for (const [path, body] of [
    ['register', singer], ['login', singer],
    ['redeem-invite', { ...singer, code, username: 'invited', email: 'invited@example.com' }],
  ]) {
    const response = await request('/api/auth/' + path, { method: 'POST', body });
    assert.equal(response.status, 200);
    assert.ok(response.headers.getSetCookie().some(value => /HttpOnly/i.test(value)));
    const member = await response.json();
    assert.ok(member.sessionId && !member.token);
    assert.equal(member.username, body.username.trim());
  }
});

test('duplicate usernames keep their message and gain the DUPLICATE code on every create path', async t => {
  const request = await serve(t, mount);
  user('taken');
  const { code } = await (await request('/api/admin/invites', { ...admin, method: 'POST' })).json();
  for (const [path, options] of [
    ['/api/auth/register', { method: 'POST', body: { username: 'taken', password: 'secret1' } }],
    ['/api/auth/redeem-invite', { method: 'POST', body: { code, username: 'taken', password: 'secret1' } }],
    ['/api/admin/users', { ...admin, method: 'POST', body: { username: 'taken', password: 'secret1' } }],
  ]) {
    const response = await request(path, options);
    assert.equal(response.status, 400, path);
    assert.deepEqual(await response.json(), { error: 'Username already taken', code: 'DUPLICATE' }, path);
  }
});

test('password change keeps its messages', async t => {
  const request = await serve(t, mount);
  const account = user('changer');
  for (const [body, error] of [
    [{ current_password: 'x' }, 'Current password and new password are required'],
    [{ current_password: 'x', new_password: 'short' }, 'New password must be at least 6 characters'],
  ]) {
    const response = await request('/api/auth/password', { ...account, method: 'PUT', body });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error });
  }
});

test('an invite used between the check and the redemption returns 400', async t => {
  const Invite = require('../lib/models/invite');
  const request = await serve(t, mount);
  const { code } = await (await request('/api/admin/invites', { ...admin, method: 'POST' })).json();
  const unused = Invite.findByCode(code);
  assert.equal((await request('/api/auth/redeem-invite', { method: 'POST', body: { code, username: 'race-first', email: 'first@example.com', password: 'secret1' } })).status, 200);
  t.mock.method(Invite, 'findByCode', () => unused);
  const response = await request('/api/auth/redeem-invite', { method: 'POST', body: { code, username: 'race-second', email: 'second@example.com', password: 'secret1' } });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Invalid or already used invite code' });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users WHERE username = 'race-second'").get().n, 0);
});

test('login rejects an over-long password before hashing it', async t => {
  const bcrypt = require('bcryptjs');
  const request = await serve(t, mount);
  const compare = t.mock.method(bcrypt, 'compare');
  const response = await request('/api/auth/login', { method: 'POST', body: { username: 'auth-routes-admin', password: 'x'.repeat(257) } });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: 'Invalid username or password' });
  assert.equal(compare.mock.callCount(), 0);
});

test('login runs a password check even when the username does not exist', async t => {
  const bcrypt = require('bcryptjs');
  const request = await serve(t, mount);
  const compare = t.mock.method(bcrypt, 'compare');
  const unknown = await request('/api/auth/login', { method: 'POST', body: { username: 'nobody-here', password: 'secret1' } });
  const wrong = await request('/api/auth/login', { method: 'POST', body: { username: 'auth-routes-admin', password: 'wrong-pass' } });
  assert.deepEqual([unknown.status, await unknown.json()], [401, { error: 'Invalid username or password' }]);
  assert.deepEqual([wrong.status, await wrong.json()], [401, { error: 'Invalid username or password' }]);
  assert.equal(compare.mock.callCount(), 2);
  // bcryptjs returns at once for anything that is not a real hash, so the unknown user must get one.
  assert.match(compare.mock.calls[0].arguments[1], /^\$2b\$10\$.{53}$/);
});

test('a disabled account gets 403 only with the right password', async t => {
  const { hashPassword } = require('../lib/auth');
  const request = await serve(t, mount);
  const { id } = user('disabled-singer');
  db.prepare('UPDATE users SET password_hash = ?, disabled = 1 WHERE id = ?').run(await hashPassword('secret1'), id);
  const login = password => request('/api/auth/login', { method: 'POST', body: { username: 'disabled-singer', password } });
  const right = await login('secret1');
  assert.deepEqual([right.status, await right.json()], [403, { error: 'Account is disabled. Contact an administrator.' }]);
  const wrong = await login('wrong-pass');
  assert.deepEqual([wrong.status, await wrong.json()], [401, { error: 'Invalid username or password' }]);
});

test('password change checks the current password', async t => {
  const request = await serve(t, mount);
  const credentials = { username: 'changing-singer', password: 'secret1', email: 'change@example.com' };
  const registered = await request('/api/auth/register', { method: 'POST', body: credentials });
  const cookie = registered.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
  const { sessionId } = await registered.json();
  const change = current_password => request('/api/auth/password', { cookie, sessionId, method: 'PUT', body: { current_password, new_password: 'secret2' } });
  const wrong = await change('wrong-pass');
  assert.deepEqual([wrong.status, await wrong.json()], [400, { error: 'Current password is incorrect' }]);
  assert.equal((await change('secret1')).status, 200);
  assert.equal((await request('/api/auth/login', { method: 'POST', body: credentials })).status, 401);
});

test('an admin password reset lets the user sign in with the new password', async t => {
  const request = await serve(t, mount);
  const { id } = user('reset-singer');
  assert.equal((await request(`/api/admin/users/${id}/password`, { ...admin, method: 'PUT', body: { password: 'fresh-pass' } })).status, 200);
  const login = await request('/api/auth/login', { method: 'POST', body: { username: 'reset-singer', password: 'fresh-pass' } });
  assert.equal(login.status, 200);
});

test('resetting a migrated password revokes sessions and retires the old password', async t => {
  const request = await serve(t, mount);
  const body = { username: 'Reset Member', email: 'reset@example.com', password: 'initial-password' };
  const signUp = await request('/api/auth/register', { method: 'POST', body });
  const cookie = signUp.headers.getSetCookie().map(line => line.split(';')[0]).join('; ');
  const { id, sessionId } = await signUp.json();
  const password = 'replacement-password';
  const reset = await request(`/api/admin/users/${id}/password`, { ...admin, method: 'PUT', body: { password } });
  assert.equal(reset.status, 200);
  assert.equal((await request('/api/auth/session', { cookie, sessionId })).status, 401);
  assert.equal((await request('/api/auth/login', { method: 'POST', body })).status, 401);
  assert.equal((await request('/api/auth/login', { method: 'POST', body: { ...body, password } })).status, 200);
});
