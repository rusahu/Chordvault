const { Router } = require('express');
const { z } = require('zod');
const { validateScopes, scopesFor, permissionsFor } = require('../shared/mcpScopes.mjs');
const { DEMO_MODE, blockInDemo } = require('../lib/demo');
const { AppError } = require('../lib/errors');
const { providerHeaders } = require('../lib/browserSession');

const input = z.strictObject({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.string()).refine(validateScopes),
  expires_in_days: z.int().min(1).max(365).default(90),
});

function metadata(key) {
  return {
    id: key.id, name: key.name, scopes: scopesFor(key.permissions),
    created_at: key.createdAt.toISOString(), expires_at: key.expiresAt.toISOString(),
    last_used_at: key.lastRequest?.toISOString() ?? null,
  };
}

function createTokenRouter() {
  const router = Router();
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.get('/', async (req, res) => {
    const { config, auth } = req.app.locals.accounts;
    const endpoint = config.baseURL + '/mcp';
    if (DEMO_MODE) return res.json({ enabled: false, endpoint, tokens: [] });
    const { apiKeys } = await auth.api.listApiKeys({ headers: providerHeaders(req) });
    res.json({ enabled: !!config.mcp, endpoint, tokens: apiKeys.map(metadata) });
  });
  router.post('/', blockInDemo, async (req, res) => {
    const { config, auth, memberships } = req.app.locals.accounts;
    if (!config.mcp) throw new AppError('MCP is disabled', 403);
    const parsed = input.safeParse(req.body);
    if (!parsed.success) throw new AppError('Invalid token name, scopes or lifetime', 400);
    const { name, scopes, expires_in_days } = parsed.data;
    const member = memberships.byMember(req.user.id);
    if (!member || member.disabled) throw new AppError('Account unavailable', 403);
    const key = await auth.api.createApiKey({ body: {
      userId: member.identity, name, permissions: permissionsFor(scopes), expiresIn: expires_in_days * 86400,
    } });
    res.status(201).json({ token: metadata(key), secret: key.key });
  });
  router.delete('/:id', blockInDemo, async (req, res) => {
    const { auth } = req.app.locals.accounts;
    const response = await auth.api.deleteApiKey({ headers: providerHeaders(req), body: { keyId: req.params.id }, asResponse: true });
    if (!response.ok) throw new AppError('Token not found', 404);
    require('../lib/models/mcpWrite').revoke('pat', req.params.id);
    res.json({ success: true });
  });
  return router;
}

module.exports = { createTokenRouter };
