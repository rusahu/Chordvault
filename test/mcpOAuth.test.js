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

test('registered OAuth app requires explicit consent, refreshes once and loses access on disconnect', async t => {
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
  const response = await post(settings, {});
  assert.equal(response.status, 201);
  const { client_id } = await response.json();
  assert.ok(client_id);
  const redirect_uri = 'https://claude.ai/api/mcp/auth_callback';
  const scope = [...allScopes, 'offline_access'].join(' ');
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
  assert.equal((await preview.json()).account, 'Singer');
  const consent = origin + '/api/auth/oauth2/consent';
  assert.equal((await post(consent, { oauth_query, accept: true })).status, 400);
  assert.equal((await post(consent, { oauth_query, accept: true, scope: 'songs:publish' })).status, 400);
  const approved = await post(consent, { oauth_query, accept: true, scope });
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
  const rotated = await (await token({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token })).json();
  assert.ok(rotated.access_token && rotated.refresh_token !== tokens.refresh_token);
  assert.deepEqual((await (await connect(rotated.access_token)).callTool(write)).structuredContent, original.structuredContent);
  const pending = await authorize();
  const { connections } = await (await fetch(settings, { headers })).json();
  assert.equal(connections.length, 1);
  assert.equal((await fetch(settings + '/' + connections[0].id, { headers, method: 'DELETE' })).status, 200);
  assert.equal((await post(consent, { oauth_query: pending, accept: true, scope })).status, 400);
  assert.equal((await fetch(resource, { headers: { authorization: 'Bearer ' + rotated.access_token } })).status, 401);
  assert.equal((await token({ grant_type: 'refresh_token', refresh_token: rotated.refresh_token })).status, 400);
});
