const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { OAuthError, OAuthErrorCode } = require('@modelcontextprotocol/server');
const { requireBearerAuth } = require('@modelcontextprotocol/express');
const { toNodeHandler } = require('@modelcontextprotocol/node');
const { createHandler, isWrite } = require('../lib/mcp/server');
const { verifyPersonalToken } = require('../lib/mcp/access');
const { DEMO_MODE } = require('../lib/demo');

function accountLimit(limit) {
  return rateLimit({ limit, windowMs: 60000, keyGenerator: req => String(req.auth.extra.user.id), legacyHeaders: false });
}

function mountMcp(app, accounts) {
  const { config } = accounts;
  if (!config.mcp || DEMO_MODE) return null;
  const origin = new URL(config.baseURL);
  const resource = new URL('/mcp', origin);
  const handler = createHandler(accounts);
  const handle = toNodeHandler(handler);
  const reads = accountLimit(200);
  const writes = accountLimit(50);
  const verifyAccessToken = async token => {
    const actor = token.startsWith('cv_pat_') ? await verifyPersonalToken(accounts, token) : await accounts.grants?.verify(token);
    if (!actor) throw new OAuthError(OAuthErrorCode.InvalidToken, 'Invalid access token');
    return { token, clientId: actor.connectionId, resource, scopes: actor.scopes, expiresAt: actor.expiresAt, extra: actor };
  };
  app.all('/mcp', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!config.mcp) return res.sendStatus(404);
    if (req.get('host') !== origin.host || (req.get('origin') !== undefined && req.get('origin') !== origin.origin)) {
      return res.sendStatus(403);
    }
    next();
  }, rateLimit({ limit: 300, windowMs: 60000, legacyHeaders: false }), (req, res, next) => {
    if (req.originalUrl.includes('?') || req.rawHeaders.filter((value, index) => index % 2 === 0 && value.toLowerCase() === 'authorization').length > 1 ||
        (req.get('authorization') && !/^Bearer [^\s,]+$/i.test(req.get('authorization')))) return res.sendStatus(401);
    next();
  }, requireBearerAuth({
    expectedResource: resource.href, verifier: { verifyAccessToken },
    resourceMetadataUrl: origin.origin + '/.well-known/oauth-protected-resource/mcp',
  }), express.json({ limit: '1mb' }), (req, res, next) => {
    const limit = isWrite(req.body?.params?.name) ? writes : reads;
    return limit(req, res, next);
  }, (req, res) => handle(req, res, req.body));
  return handler;
}

module.exports = { mountMcp };
