const { validateScopes, scopesFor } = require('../../shared/mcpScopes.mjs');
const { DEMO_MODE } = require('../demo');
const { db } = require('../db');

function principal(accounts, identity, scopes, connectionKind, connectionId, expiresAt) {
  if (!accounts.config.mcp || DEMO_MODE || !validateScopes(scopes) ||
      !Number.isFinite(expiresAt) || expiresAt <= Date.now() / 1000) return null;
  const member = accounts.memberships.byIdentity(identity);
  if (!member || member.disabled) return null;
  const user = { id: member.id, username: member.username, role: 'user' };
  return { user, identity, scopes, connectionKind, connectionId, expiresAt };
}

async function verifyPersonalToken(accounts, secret) {
  if (!accounts.config.mcp || !secret?.startsWith('cv_pat_')) return null;
  const { valid, key } = await accounts.auth.api.verifyApiKey({ body: { key: secret } });
  if (!valid || !key?.enabled || !key.expiresAt) return null;
  return principal(accounts, key.referenceId, scopesFor(key.permissions), 'pat', key.id, Math.floor(key.expiresAt.getTime() / 1000));
}

function currentPersonalToken(accounts, access) {
  const key = db.prepare('SELECT permissions, expiresAt FROM apikey WHERE id = ? AND referenceId = ? AND enabled = 1')
    .get(access.connectionId, access.identity);
  if (!key) return null;
  return principal(accounts, access.identity, scopesFor(JSON.parse(key.permissions)), 'pat', access.connectionId,
    Math.floor(Date.parse(key.expiresAt) / 1000));
}

module.exports = { verifyPersonalToken, currentPersonalToken, principal };
