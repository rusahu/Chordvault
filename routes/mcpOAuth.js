const express = require('express');
const path = require('node:path');
const { rateLimit } = require('express-rate-limit');
const { mcpAuthMetadataRouter } = require('@modelcontextprotocol/express');
const { verifyOAuthQueryParams } = require('@better-auth/oauth-provider');
const { createAuthHandler } = require('../lib/betterAuth');
const { requireAuth } = require('../lib/auth');
const { providerHeaders } = require('../lib/browserSession');
const { AppError } = require('../lib/errors');
const { DEMO_MODE, blockInDemo } = require('../lib/demo');
const { z } = require('zod');
const { validateScopes } = require('../shared/mcpScopes.mjs');

function noStore(req, res, next) {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin' });
  next();
}

function connectionRouter() {
  const router = express.Router();
  router.use(noStore);
  router.get('/', (req, res) => {
    const { config, memberships, grants } = req.app.locals.accounts;
    if (DEMO_MODE) return res.json({ connections: [] });
    const { identity } = memberships.byMember(req.user.id);
    res.json({ enabled: !!config.mcp, connections: grants.list(identity) });
  });
  router.delete('/:id', blockInDemo, (req, res) => {
    const { grants, memberships } = req.app.locals.accounts;
    grants.disconnect(memberships.byMember(req.user.id).identity, req.params.id);
    res.json({ success: true });
  });
  return router;
}

// Public MCP registrations have no browser identity or library access.
const registration = z.object({
  client_name: z.string().trim().min(1).max(100).regex(/^[^\p{Cc}\p{Cf}]+$/u).optional(),
  redirect_uris: z.array(z.url({ protocol: /^https?$/ }).max(2048)).min(1).max(8),
  grant_types: z.array(z.enum(['authorization_code', 'refresh_token'])).max(2).optional(),
  response_types: z.array(z.literal('code')).length(1).optional(),
  token_endpoint_auth_method: z.enum(['none', 'client_secret_basic', 'client_secret_post']).optional(),
  application_type: z.enum(['web', 'native']).optional(),
  scope: z.string().optional(),
  resources: z.array(z.string()).optional(),
  skip_consent: z.never().optional(),
});

async function mountOAuth(accounts) {
  const { config, auth, memberships, grants } = accounts;
  if (!config.mcp || DEMO_MODE) return () => {};
  const metadata = await auth.api.getOAuthServerConfig();
  const resource = config.baseURL + '/mcp';
  const handle = createAuthHandler(auth);
  const limit = rateLimit({ limit: 60, windowMs: 60000, legacyHeaders: false });
  const registrations = rateLimit({ limit: 20, windowMs: 60000, legacyHeaders: false });
  async function register(req, res) {
    const request = registration.safeParse(req.body);
    if (!request.success) return res.status(400).json({ error: 'invalid_client_metadata' });
    const response = await auth.api.registerOAuthClient({ body: request.data, asResponse: true });
    res.status(response.status).json(await response.json());
  }
  const restricted = (req, res, next) => {
    if (!config.mcp) return res.sendStatus(404);
    if (req.get('host') !== new URL(config.baseURL).host) return res.sendStatus(403);
    return noStore(req, res, next);
  };
  async function consent(req, res) {
    if (req.get('origin') !== config.baseURL) throw new AppError('Invalid origin', 403);
    const { oauth_query, scope, accept } = req.body || {};
    const member = memberships.byMember(req.user.id);
    if (typeof oauth_query !== 'string' || !await verifyOAuthQueryParams(oauth_query, config.secret)) {
      throw new AppError('Invalid or expired consent', 400);
    }
    if (req.path.endsWith('/continue')) {
      const result = await auth.api.oauth2Continue({
        headers: { ...providerHeaders(req), origin: config.baseURL }, asResponse: true,
        body: { postLogin: true, oauth_query },
      });
      if (!result.ok) throw new AppError('Restart the connection from your assistant', 400);
      const url = new URL((await result.json()).url, config.baseURL);
      if (url.origin !== config.baseURL || url.pathname !== '/consent') throw new AppError('Invalid continuation', 400);
      return res.json({ url: url.href });
    }
    const client = grants.pending(oauth_query, member.identity);
    if (!client) throw new AppError('Invalid or expired consent', 400);
    const params = new URLSearchParams(oauth_query);
    const requested = (params.get('scope') || '').split(' ');
    if (req.path.endsWith('/preview')) return res.json({
      name: client.name || 'MCP client', redirectOrigin: new URL(params.get('redirect_uri')).origin, requested, account: req.user.username,
    });
    const selected = typeof scope === 'string' ? scope.split(' ') : [];
    if (typeof accept !== 'boolean' || (accept && (!validateScopes(selected.filter(s => s !== 'offline_access')) ||
        selected.some(s => !requested.includes(s)) || new Set(selected).size !== selected.length))) {
      throw new AppError('Select valid permissions requested by the app', 400);
    }
    const keepAccess = selected.includes('offline_access');
    if (accept && keepAccess && req.body.keep_until_disconnected !== true) {
      throw new AppError('Reload the consent screen to confirm continued access', 400);
    }
    const response = await auth.api.oauth2Consent({
      headers: { ...providerHeaders(req), origin: config.baseURL }, asResponse: true,
      body: { accept, ...(accept ? { scope } : {}), oauth_query },
    });
    if (!response.ok) throw new AppError('Could not complete consent', 400);
    const result = await response.json();
    if (accept && new URL(result.url, config.baseURL).searchParams.has('code')) {
      grants.setLifetime(client.grantId, member.identity, keepAccess);
    }
    res.json(result);
  }
  return app => {
    app.get('/.well-known/oauth-authorization-server/api/auth', restricted, (_req, res) => res.json(metadata));
    app.use(mcpAuthMetadataRouter({ oauthMetadata: metadata, resourceServerUrl: new URL(resource), scopesSupported: metadata.scopes_supported }));
    app.post('/api/auth/oauth2/register', restricted, registrations, express.json({ limit: '8kb' }), register);
    app.get('/api/auth/oauth2/authorize', restricted, limit, (req, res, next) => {
      if (typeof req.query.client_id !== 'string') return res.sendStatus(400);
      if (req.query.prompt && req.query.prompt !== 'consent') return res.sendStatus(400);
      if (!req.query.prompt) {
        req.url += '&prompt=consent';
        req.originalUrl = req.url;
      }
      next();
    }, handle);
    app.post(['/api/auth/oauth2/token', '/api/auth/oauth2/revoke'], restricted, limit, handle);
    app.post(['/api/auth/oauth2/consent', '/api/auth/oauth2/preview', '/api/auth/oauth2/continue'], restricted, limit, express.json({ limit: '32kb' }), requireAuth, consent);
    app.get(['/login', '/consent'], restricted, async (req, res) => {
      const query = req.originalUrl.split('?')[1];
      if (!query || !await verifyOAuthQueryParams(query, config.secret)) return res.sendStatus(400);
      res.sendFile(path.resolve(__dirname, '../public/index.html'));
    });
  };
}

module.exports = { mountOAuth, connectionRouter };
