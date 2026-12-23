const { Router } = require('express');
const { z } = require('zod');
const { validateScopes, scopesFor, permissionsFor } = require('../shared/mcpScopes.mjs');
const { DEMO_MODE, blockInDemo } = require('../lib/demo');
const { AppError } = require('../lib/errors');
const { providerHeaders } = require('../lib/browserSession');
const { LIMITS } = require('../lib/constants');

const fields = {
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.string()).refine(validateScopes),
};
const limits = LIMITS.TOKEN_LIFETIME;
const input = z.union([
  z.strictObject({ ...fields, expires_in_days: z.int().min(1).max(limits.days).default(90) }),
  z.strictObject({ ...fields, expires_in_months: z.int().min(1).max(limits.months) }),
  z.strictObject({ ...fields, expires_in_years: z.int().min(1).max(limits.years) }),
  z.strictObject({ ...fields, never_expires: z.literal(true) }),
]);

function lifetime({ expires_in_days: days, expires_in_months: months, expires_in_years: years, never_expires }) {
  if (never_expires) return null;
  const today = globalThis.Temporal.Now.plainDateISO('UTC');
  return today.until(today.add({ days, months, years })).days * 86400;
}

function metadata(key) {
  return {
    id: key.id, name: key.name, scopes: scopesFor(key.permissions),
    created_at: key.createdAt.toISOString(), expires_at: key.expiresAt?.toISOString() ?? null,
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
    const { name, scopes } = parsed.data;
    const member = memberships.byMember(req.user.id);
    if (!member || member.disabled) throw new AppError('Account unavailable', 403);
    const key = await auth.api.createApiKey({ body: {
      userId: member.identity, name, permissions: permissionsFor(scopes), expiresIn: lifetime(parsed.data),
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
