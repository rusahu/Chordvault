const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { Client, StreamableHTTPClientTransport } = require('@modelcontextprotocol/client');
const { startProbe } = require('./helpers/mcpProbe');

const redirect = 'https://client.example.com/callback';
const scope = 'songs:read songs:write offline_access';

async function signUp(auth, origin, forwardedFor) {
  const session = await fetch(origin + '/api/auth/sign-up/email', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': forwardedFor },
    body: JSON.stringify({ name: 'Probe', username: 'Probe', email: 'probe@example.com', password: randomUUID() }),
  });
  assert.equal(session.status, 200);
  const headers = { cookie: session.headers.getSetCookie().map(c => c.split(';')[0]).join('; '), origin };
  const { user, session: stored } = await auth.api.getSession({ headers });
  return { headers, user, ipAddress: stored.ipAddress };
}

test('Better Auth records the client address selected by the application proxy policy', async t => {
  const { origin, auth } = await startProbe(t, { behindProxy: true });
  const { ipAddress } = await signUp(auth, origin, '192.0.2.55, 198.51.100.42');
  assert.equal(ipAddress, '198.51.100.42');
});

async function provision(auth, origin) {
  const { headers, user, ipAddress } = await signUp(auth, origin, '192.0.2.55');
  assert.equal(ipAddress, '127.0.0.1');
  const register = body => auth.api.adminCreateOAuthClient({
    headers, body: { resources: [origin + '/mcp'], ...body },
  });
  const createClient = name => register({
    client_name: name, redirect_uris: [redirect], scope,
    token_endpoint_auth_method: 'none', require_pkce: true,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
  });
  const client = await createClient('Local test');
  const inspector = await register({
    client_name: 'Local resource', redirect_uris: ['https://resource.example.com/unused'], token_endpoint_auth_method: 'client_secret_post',
  });
  return { client, createClient, inspector, headers, user };
}

async function requestConsent(metadata, headers, resource, clientId) {
  const verifier = randomBytes(48).toString('base64url');
  const state = randomUUID();
  const params = new URLSearchParams({
    prompt: 'consent', response_type: 'code', client_id: clientId, redirect_uri: redirect, scope, resource, state,
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  const request = await fetch(metadata.authorization_endpoint + '?' + params, { headers, redirect: 'manual' });
  // Better Auth returns a redirect envelope for fetch and a Location header for navigation.
  const location = request.status === 302 ? request.headers.get('location') : (await request.json()).url;
  const consent = new URL(location, headers.origin);
  assert.equal(consent.pathname, '/consent');
  return { consent, verifier, state };
}

async function approve(metadata, headers, consent) {
  return fetch(metadata.issuer + '/oauth2/consent', {
    method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ accept: true, scope: 'songs:read offline_access', oauth_query: consent.search.slice(1) }),
  });
}

async function authorize(metadata, headers, resource, clientId) {
  const { consent, verifier, state } = await requestConsent(metadata, headers, resource, clientId);
  const response = await approve(metadata, headers, consent);
  assert.equal(response.status, 200);
  const returned = new URL((await response.json()).url);
  assert.equal(returned.searchParams.get('state'), state);
  return { code: returned.searchParams.get('code'), code_verifier: verifier };
}

test('real MCP discovery and tool call honor consent, token rotation and replay revocation', async t => {
  const { origin, auth, setClients, grants } = await startProbe(t);
  const resource = origin + '/mcp';
  const missing = await fetch(resource);
  assert.equal(missing.status, 401);
  const endpoint = missing.headers.get('www-authenticate').match(/resource_metadata="([^"]+)"/)[1];
  assert.equal(endpoint, origin + '/.well-known/oauth-protected-resource/mcp');
  const info = await (await fetch(endpoint)).json();
  assert.equal(info.resource, resource);
  assert.deepEqual(info.authorization_servers, [origin + '/api/auth']);
  const metadata = await (await fetch(origin + '/.well-known/oauth-authorization-server/api/auth')).json();
  assert.equal(metadata.issuer, info.authorization_servers[0]);
  assert.ok(metadata.scopes_supported.includes('offline_access'));
  assert.deepEqual(metadata.code_challenge_methods_supported, ['S256']);
  const { client, inspector, headers, user } = await provision(auth, origin);
  setClients(user, inspector, client);
  const grant = await authorize(metadata, headers, resource, client.client_id);
  const exchange = async values => (await fetch(metadata.token_endpoint, {
    method: 'POST', body: new URLSearchParams({ client_id: client.client_id, resource, ...values }),
  })).json();
  const tokens = await exchange({ ...grant, grant_type: 'authorization_code', redirect_uri: redirect });
  assert.equal(tokens.scope, 'songs:read offline_access');
  assert.ok(tokens.refresh_token);
  const refresh = () => exchange({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token });
  const rotated = await refresh();
  assert.ok(rotated.refresh_token && rotated.refresh_token !== tokens.refresh_token);
  const api = new Client({ name: 'compatibility-test', version: '1.0' });
  t.after(() => api.close());
  const bearer = token => ({ authorization: 'Bearer ' + token });
  await api.connect(new StreamableHTTPClientTransport(new URL(resource), {
    requestInit: { headers: bearer(rotated.access_token) },
  }));
  assert.deepEqual((await api.listTools()).tools.map(tool => tool.name), ['whoami']);
  const result = await api.callTool({ name: 'whoami', arguments: {} });
  assert.equal(result.content[0].text, user.id + ' songs:read');
  const status = async token => (await fetch(resource, { headers: bearer(token) })).status;
  assert.equal(await status(rotated.refresh_token), 401);
  assert.equal((await refresh()).error, 'invalid_grant');
  assert.equal(await status(rotated.access_token), 401);

  async function reconnect() {
    grants.open(user.id, client.client_id);
    const code = await authorize(metadata, headers, resource, client.client_id);
    const fresh = await exchange({ ...code, grant_type: 'authorization_code', redirect_uri: redirect });
    assert.ok(fresh.refresh_token);
    return fresh;
  }
  const disconnect = await reconnect();
  const pending = await authorize(metadata, headers, resource, client.client_id);
  grants.close(user.id, client.client_id);
  const current = await reconnect();
  const stale = await exchange({ ...pending, grant_type: 'authorization_code', redirect_uri: redirect });
  assert.equal(stale.error, 'invalid_grant');
  const renew = token => exchange({ grant_type: 'refresh_token', refresh_token: token.refresh_token });
  assert.equal(await status(disconnect.access_token), 401);
  assert.equal((await renew(disconnect)).error, 'invalid_grant');
  const latest = await renew(current);
  assert.ok(latest.access_token);
  grants.expire(user.id, client.client_id);
  assert.equal(await status(latest.access_token), 401);
  assert.equal((await renew(latest)).error, 'invalid_grant');
  const replacement = await reconnect();
  assert.ok(replacement.access_token);
  assert.equal(await status(latest.access_token), 401);
});

test('disconnect rejects a pending consent without affecting another client', async t => {
  const { origin, auth, grants, setClients } = await startProbe(t);
  const { client, createClient, inspector, headers, user } = await provision(auth, origin);
  const second = await createClient('Other client');
  setClients(user, inspector, client, second);
  const metadata = await auth.api.getOAuthServerConfig();
  const resource = origin + '/mcp';
  const secondCode = await authorize(metadata, headers, resource, second.client_id);
  const instant = Date.now();
  const clock = t.mock.method(Date, 'now', () => instant);
  const pending = await requestConsent(metadata, headers, resource, client.client_id);
  grants.close(user.id, client.client_id);
  grants.open(user.id, client.client_id);
  clock.mock.restore();
  const rejected = await approve(metadata, headers, pending.consent);
  assert.equal(rejected.status, 400);
  assert.equal((await rejected.json()).error, 'invalid_grant');
  const fresh = await requestConsent(metadata, headers, resource, client.client_id);
  assert.equal((await approve(metadata, headers, fresh.consent)).status, 200);
  assert.equal((await approve(metadata, headers, fresh.consent)).status, 400);
  const response = await fetch(metadata.token_endpoint, {
    method: 'POST', body: new URLSearchParams({
      ...secondCode, grant_type: 'authorization_code', redirect_uri: redirect, client_id: second.client_id, resource,
    }),
  });
  assert.equal(response.status, 200);
  const tokens = await response.json();
  const api = new Client({ name: 'second-client', version: '1.0' });
  t.after(() => api.close());
  await api.connect(new StreamableHTTPClientTransport(new URL(resource), {
    requestInit: { headers: { authorization: 'Bearer ' + tokens.access_token } },
  }));
  assert.equal((await api.callTool({ name: 'whoami', arguments: {} })).content[0].text, user.id + ' songs:read');
});
