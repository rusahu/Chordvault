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
    res.json({ enabled: !!config.mcp, client_id: grants.clientId(), connections: grants.list(identity) });
  });
  router.post('/', blockInDemo, async (req, res) => {
    if (req.user.role !== 'owner') throw new AppError('Owner access required', 403);
    const client_id = await req.app.locals.accounts.grants.provision(providerHeaders(req));
    res.status(201).json({ client_id });
  });
  router.delete('/:id', blockInDemo, (req, res) => {
    const { grants, memberships } = req.app.locals.accounts;
    grants.disconnect(memberships.byMember(req.user.id).identity, req.params.id);
    res.json({ success: true });
  });
  return router;
}

async function mountOAuth(accounts) {
  const { config, auth, memberships, grants } = accounts;
  if (!config.mcp || DEMO_MODE) return () => {};
  const metadata = await auth.api.getOAuthServerConfig();
  const resource = config.baseURL + '/mcp';
  const handle = createAuthHandler(auth);
  const limit = rateLimit({ limit: 60, windowMs: 60000, legacyHeaders: false });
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
    if (!grants.pending(oauth_query, member.identity)) throw new AppError('Invalid or expired consent', 400);
    const params = new URLSearchParams(oauth_query);
    const requested = (params.get('scope') || '').split(' ');
    if (req.path.endsWith('/preview')) return res.json({ name: 'Claude', requested, account: req.user.username });
    const selected = typeof scope === 'string' ? scope.split(' ') : [];
    if (typeof accept !== 'boolean' || (accept && (!validateScopes(selected.filter(s => s !== 'offline_access')) ||
        selected.some(s => !requested.includes(s)) || new Set(selected).size !== selected.length))) {
      throw new AppError('Select valid permissions requested by the app', 400);
    }
    const response = await auth.api.oauth2Consent({
      headers: { ...providerHeaders(req), origin: config.baseURL }, asResponse: true,
      body: { accept, ...(accept ? { scope } : {}), oauth_query },
    });
    if (!response.ok) throw new AppError('Could not complete consent', 400);
    res.json(await response.json());
  }
  return app => {
    app.get('/.well-known/oauth-authorization-server/api/auth', restricted, (_req, res) => res.json(metadata));
    app.use(mcpAuthMetadataRouter({ oauthMetadata: metadata, resourceServerUrl: new URL(resource), scopesSupported: metadata.scopes_supported }));
    app.get('/api/auth/oauth2/authorize', restricted, limit, (req, res, next) => {
      if (!req.query.client_id || req.query.client_id !== grants.clientId()) return res.sendStatus(400);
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
