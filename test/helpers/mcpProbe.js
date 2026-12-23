const http = require('node:http');
const https = require('node:https');
const { readFileSync } = require('node:fs');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const Database = require('better-sqlite3');
const { createProbeGrants } = require('./probeGrants');
const { McpServer, createMcpHandler, OAuthError, OAuthErrorCode } = require('@modelcontextprotocol/server');
const { toNodeHandler } = require('@modelcontextprotocol/node');
const { requireBearerAuth, mcpAuthMetadataRouter } = require('@modelcontextprotocol/express');
const { createApp } = require('../../lib/app');
const { createIdentityProvider, createAuthHandler } = require('../../lib/betterAuth');

function probeServer() {
  const server = new McpServer({ name: 'chordvault-probe', version: '1.0' });
  server.registerTool('whoami', { description: 'Check the test identity', inputSchema: {} }, async (_, ctx) => {
    const { extra, scopes } = ctx.http.authInfo;
    return { content: [{ type: 'text', text: extra.subject + ' ' + scopes.join(' ') }] };
  });
  return server;
}

function testListener(directory) {
  if (!directory) return http.createServer();
  return https.createServer({ cert: readFileSync(directory + '/server.pem'), key: readFileSync(directory + '/server.key') });
}

async function startProbe(t, { behindProxy = false } = {}) {
  const db = new Database(':memory:');
  const httpServer = testListener(process.env.CV_TEST_TLS_DIR);
  const handler = createMcpHandler(probeServer);
  t.after(async () => {
    await handler.close();
    httpServer.closeAllConnections();
    await new Promise(resolve => httpServer.close(resolve));
    db.close();
  });
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const origin = (process.env.CV_TEST_TLS_DIR ? 'https' : 'http') + '://127.0.0.1:' + httpServer.address().port;
  const resource = origin + '/mcp';
  const grants = createProbeGrants(db);
  const auth = await createIdentityProvider(db, { baseURL: origin, secret: randomUUID() + randomUUID(), mcp: true, grants });
  const oauthMetadata = await auth.api.getOAuthServerConfig();
  let credentials;
  function setClients(user, inspector, ...clients) {
    for (const client of clients) grants.open(user.id, client.client_id);
    credentials = { client_id: inspector.client_id, client_secret: inspector.client_secret };
  }
  async function verifyAccessToken(token) {
    const result = await auth.api.oauth2Introspect({ body: { ...credentials, token } });
    if (!result.active || !grants.active(result.grant_id, result.sub, result.client_id) || result.iss !== oauthMetadata.issuer || result.aud !== resource ||
        !result.sub || !result.scope.split(' ').includes('songs:read')) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, 'Invalid access token');
    }
    return { token, clientId: result.client_id, resource: new URL(resource), scopes: ['songs:read'],
      expiresAt: result.exp, extra: { subject: result.sub } };
  }
  const app = createApp(() => {}, router => {
    if (!behindProxy) router.set('trust proxy', false);
    router.all('/api/auth/*path', createAuthHandler(auth));
    router.get('/.well-known/oauth-authorization-server/api/auth', (_req, res) => res.json(oauthMetadata));
    router.use(mcpAuthMetadataRouter({
      oauthMetadata, resourceServerUrl: new URL(resource), scopesSupported: oauthMetadata.scopes_supported,
    }));
    router.all('/mcp', requireBearerAuth({
      expectedResource: resource, verifier: { verifyAccessToken },
      resourceMetadataUrl: origin + '/.well-known/oauth-protected-resource/mcp',
    }), toNodeHandler(handler));
  });
  httpServer.on('request', app);
  return { origin, auth, setClients, grants };
}

module.exports = { startProbe };
