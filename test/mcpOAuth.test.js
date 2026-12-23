const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { Client, StreamableHTTPClientTransport } = require('@modelcontextprotocol/client');
process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = randomUUID();
const { db } = require('../lib/db');
const { createAccounts, mountAccounts } = require('../lib/accounts');
const { createApp } = require('../lib/app');
const { mountMcp } = require('../routes/mcp');
const { mountOAuth } = require('../routes/mcpOAuth');
const { createAuthRouter } = require('../routes/auth');
const { createSettingsRouter } = require('../routes/settings');
const { allScopes } = require('../shared/mcpScopes.mjs');

test('independent OAuth clients register, request consent, refresh and disconnect separately', async t => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const accounts = await createAccounts({ baseURL: origin, password: true, mcp: true, secret: randomUUID() + randomUUID(), logger: { disabled: true } });
  const mount = await mountOAuth(accounts);
  let handler;
  server.on('request', createApp(app => {
    app.use('/api/auth', createAuthRouter());
    app.use('/api', createSettingsRouter());
  }, app => {
    mount(app);
    mountAccounts(app, accounts);
    handler = mountMcp(app, accounts);
  }));
  t.after(async () => {
    await handler?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  const resource = origin + '/mcp';
  const metadata = await (await fetch(origin + '/.well-known/oauth-authorization-server/api/auth')).json();
  const info = await (await fetch(origin + '/.well-known/oauth-protected-resource/mcp')).json();
  assert.equal(info.resource, resource);
  assert.equal(metadata.issuer, origin + '/api/auth');
  const headers = { origin, 'content-type': 'application/json' };
  const post = (url, body) => fetch(url, { headers, method: 'POST', body: JSON.stringify(body), redirect: 'manual' });
  const registration = await post(origin + '/api/auth/register', { username: 'Singer', password: randomUUID(), email: 'owner@example.com' });
  headers.cookie = registration.headers.getSetCookie().map(line => line.split(';')[0]).join('; ');
  headers['x-chordvault-session'] = (await registration.json()).sessionId;
  const settings = origin + '/api/settings/mcp-connections';
  assert.equal(metadata.registration_endpoint, origin + '/api/auth/oauth2/register');
  const scope = [...allScopes, 'offline_access'].join(' ');
  const register = (name, callback, extra = {}) => fetch(metadata.registration_endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: name, redirect_uris: [callback], token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], ...extra }),
  });
  const redirect_uri = 'http://127.0.0.1:49152/callback';
  const response = await register('Practice desktop', redirect_uri);
  assert.equal(response.status, 201);
  const { client_id, client_secret } = await response.json();
  assert.ok(client_id);
  assert.equal(client_secret, undefined);
  const callback = 'https://music.example.org/return';
  const second = await (await register('Practice web', callback, { token_endpoint_auth_method: 'client_secret_basic' })).json();
  assert.ok(second.client_id && second.client_id !== client_id);
  for (const [uri, extra] of [
    ['http://music.example.org/return', {}], [callback, { skip_consent: true }],
    [callback, { grant_types: ['client_credentials'] }], [callback, { resources: [origin + '/other'] }],
    ['https://music.example.org/return#fragment', {}], ['custom-app:/return', {}],
  ]) assert.equal((await register('Invalid', uri, extra)).status, 400);
  assert.deepEqual((await (await fetch(settings, { headers })).json()).connections, []);
  const verifier = randomBytes(48).toString('base64url');
  const query = new URLSearchParams({
    response_type: 'code', client_id, redirect_uri, scope, resource, state: randomUUID(),
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const authorize = async () => {
    const request = await fetch(metadata.authorization_endpoint + '?' + query, { headers, redirect: 'manual' });
    const url = new URL(request.status === 302 ? request.headers.get('location') : (await request.json()).url, origin);
    assert.equal(url.pathname, '/consent');
    return url.search.slice(1);
  };
  await t.test('an existing pre-registered public client can still reach consent', async () => {
    const previous = await accounts.auth.api.adminCreateOAuthClient({
      headers, body: { resources: [resource], client_name: 'Previous connector', scope,
        redirect_uris: ['https://existing.example.org/return'], token_endpoint_auth_method: 'none',
        require_pkce: true, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] },
    });
    const old = new URLSearchParams(query);
    old.set('client_id', previous.client_id);
    old.set('redirect_uri', 'https://existing.example.org/return');
    const request = await fetch(metadata.authorization_endpoint + '?' + old, { headers, redirect: 'manual' });
    const url = new URL(request.headers.get('location') || (await request.json()).url, origin);
    const oauth_query = url.search.slice(1);
    const preview = await post(origin + '/api/auth/oauth2/preview', { oauth_query });
    assert.equal((await preview.json()).name, 'Previous connector');
    assert.equal((await post(origin + '/api/auth/oauth2/consent', { oauth_query, accept: false })).status, 200);
  });
  const signedOut = await fetch(metadata.authorization_endpoint + '?' + query, { redirect: 'manual' });
  const loginUrl = new URL(signedOut.status === 302 ? signedOut.headers.get('location') : (await signedOut.json()).url, origin);
  assert.equal(loginUrl.pathname, '/login');
  const continued = await post(origin + '/api/auth/oauth2/continue', { oauth_query: loginUrl.search.slice(1) });
  assert.equal(continued.status, 200);
  const consentPage = new URL((await continued.json()).url, origin);
  assert.equal(consentPage.pathname, '/consent');
  const oauth_query = consentPage.search.slice(1);
  const preview = await post(origin + '/api/auth/oauth2/preview', { oauth_query });
  assert.equal(preview.status, 200);
  assert.deepEqual(await preview.json(), { account: 'Singer', name: 'Practice desktop', redirectOrigin: 'http://127.0.0.1:49152', requested: scope.split(' ') });
  const consent = origin + '/api/auth/oauth2/consent';
  assert.equal((await post(consent, { oauth_query, accept: true })).status, 400);
  assert.equal((await post(consent, { oauth_query, accept: true, scope: 'songs:publish' })).status, 400);
  assert.equal((await post(consent, { oauth_query, accept: true, scope })).status, 400);
  const approved = await post(consent, { oauth_query, accept: true, scope, keep_until_disconnected: true });
  assert.equal(approved.status, 200);
  const target = new URL((await approved.json()).url);
  assert.equal(target.searchParams.get('state'), query.get('state'));
  const token = async body => fetch(metadata.token_endpoint, {
    method: 'POST', body: new URLSearchParams({ client_id, resource, ...body }),
  });
  const issued = await token({ grant_type: 'authorization_code', code: target.searchParams.get('code'), redirect_uri, code_verifier: verifier });
  assert.equal(issued.status, 200);
  const tokens = await issued.json();
  const connect = async accessToken => {
    const client = new Client({ name: 'test', version: '1' });
    t.after(() => client.close());
    await client.connect(new StreamableHTTPClientTransport(new URL(resource), {
      requestInit: { headers: { authorization: 'Bearer ' + accessToken } },
    }));
    return client;
  };
  const first = await connect(tokens.access_token);
  assert.equal((await first.listTools()).tools.length, 16);
  const write = { name: 'create_song', arguments: { idempotency_key: randomUUID(), content: '{title: Test}\n[D]Verse' } };
  const original = await first.callTool(write);
  assert.ok(original.structuredContent?.id);
  let rotated = await (await token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token })).json();
  assert.ok(rotated.access_token && rotated.refresh_token !== tokens.refresh_token);
  assert.deepEqual((await (await connect(rotated.access_token)).callTool(write)).structuredContent, original.structuredContent);
  await t.test('a previous deadline changes only on fresh approval and old credentials cannot renew', async () => {
    const deadline = Date.now() + 30 * 86400000;
    db.prepare('UPDATE mcp_grants SET deadline = ? WHERE client = ?').run(deadline, client_id);
    const expires = async () => (await (await fetch(settings, { headers })).json()).connections[0].expires_at;
    query.set('state', randomUUID());
    assert.equal((await post(consent, { oauth_query: await authorize(), accept: false })).status, 200);
    assert.equal(await expires(), new Date(deadline).toISOString());
    query.set('state', randomUUID());
    const approval = await post(consent, { oauth_query: await authorize(), accept: true, scope, keep_until_disconnected: true });
    const code = new URL((await approval.json()).url).searchParams.get('code');
    assert.equal(await expires(), null);
    assert.equal((await token({ grant_type: 'refresh_token', refresh_token: rotated.refresh_token })).status, 400);
    rotated = await (await token({ grant_type: 'authorization_code', code, redirect_uri, code_verifier: verifier })).json();
    assert.ok(rotated.refresh_token);
  });
  await t.test('continued access survives years without use and rotates the refresh token', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 5 * 365 * 86400000 });
    assert.equal((await fetch(resource, { headers: { authorization: 'Bearer ' + rotated.access_token } })).status, 401);
    const renewed = await token({ grant_type: 'refresh_token', refresh_token: rotated.refresh_token });
    assert.equal(renewed.status, 200);
    const next = await renewed.json();
    assert.ok(next.refresh_token && next.refresh_token !== rotated.refresh_token);
    assert.equal((await (await connect(next.access_token)).listTools()).tools.length, 16);
    rotated = next;
  });
  const pending = await authorize();
  query.set('client_id', second.client_id);
  query.set('redirect_uri', callback);
  query.set('state', randomUUID());
  const secondQuery = await authorize();
  const secondPreview = await (await post(origin + '/api/auth/oauth2/preview', { oauth_query: secondQuery })).json();
  assert.equal(secondPreview.name, 'Practice web');
  assert.equal(secondPreview.redirectOrigin, 'https://music.example.org');
  const approvedWeb = await post(consent, { oauth_query: secondQuery, accept: true, scope: 'songs:read' });
  const webCode = new URL((await approvedWeb.json()).url).searchParams.get('code');
  const basic = Buffer.from(second.client_id + ':' + second.client_secret).toString('base64');
  const exchange = await fetch(metadata.token_endpoint, {
    method: 'POST', headers: { authorization: 'Basic ' + basic },
    body: new URLSearchParams({ grant_type: 'authorization_code', resource, code: webCode, redirect_uri: callback, code_verifier: verifier }),
  });
  assert.equal(exchange.status, 200);
  const webToken = await exchange.json();
  assert.equal(webToken.refresh_token, undefined);
  const web = await connect(webToken.access_token);
  const { connections } = await (await fetch(settings, { headers })).json();
  assert.equal(connections.find(app => app.name === 'Practice desktop').expires_at, null);
  assert.ok(Date.parse(connections.find(app => app.name === 'Practice web').expires_at) > Date.now());
  assert.deepEqual(connections.map(app => app.name).sort(), ['Practice desktop', 'Practice web']);
  assert.deepEqual(connections.map(app => app.origins).flat().sort(), ['http://127.0.0.1:49152', 'https://music.example.org']);
  assert.equal((await fetch(settings + '/' + connections.find(app => app.name === 'Practice desktop').id, { headers, method: 'DELETE' })).status, 200);
  assert.equal((await post(consent, { oauth_query: pending, accept: true, scope, keep_until_disconnected: true })).status, 400);
  assert.equal((await fetch(resource, { headers: { authorization: 'Bearer ' + rotated.access_token } })).status, 401);
  assert.equal((await token({ grant_type: 'refresh_token', refresh_token: rotated.refresh_token })).status, 400);
  const remaining = await (await fetch(settings, { headers })).json();
  assert.deepEqual(remaining.connections.map(app => app.name), ['Practice web']);
  const tools = (await web.listTools()).tools;
  assert.ok(tools.length && tools.every(tool => tool.annotations.readOnlyHint));
});
