const { allScopes } = require('../../shared/mcpScopes.mjs');
const { db } = require('../db');
const { MCP_NO_EXPIRY, MCP_ACCESS_SECONDS } = require('../constants');
const { principal } = require('./access');
const { AppError } = require('../errors');
const receipts = require('../models/mcpWrite');

function createConnections(accounts, grants) {
  const { config, auth } = accounts;
  const resource = config.baseURL + '/mcp';
  const setLifetime = db.transaction((id, identity, keepAccess) => {
    // A previous approval must not inherit a longer lifetime on reauthorization.
    db.prepare('DELETE FROM oauthRefreshToken WHERE referenceId = ? AND userId = ?').run(id, identity);
    const deadline = keepAccess ? MCP_NO_EXPIRY : Date.now() + MCP_ACCESS_SECONDS * 1000;
    db.prepare('UPDATE mcp_grants SET deadline = ? WHERE id = ? AND member = ? AND deadline > ?')
      .run(deadline, id, identity, Date.now());
  });
  const enabledBefore = () => db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'oauthConsent'").get();
  function list(identity) {
    if (!enabledBefore()) return [];
    return db.prepare(`SELECT g.id, g.deadline, c.name, c.redirectUris, a.scopes, a.createdAt, g.last_used
      FROM mcp_grants g JOIN oauthConsent a ON a.referenceId = g.id AND a.userId = g.member AND a.clientId = g.client
      JOIN oauthClient c ON c.clientId = g.client WHERE g.member = ? AND g.deadline > ?`).all(identity, Date.now()).map(row => ({
      id: row.id, name: row.name || 'MCP client', scopes: JSON.parse(row.scopes),
      origins: [...new Set(JSON.parse(row.redirectUris).map(uri => new URL(uri).origin))],
      expires_at: row.deadline === MCP_NO_EXPIRY ? null : new Date(row.deadline).toISOString(),
      created_at: new Date(row.createdAt).toISOString(),
      last_used_at: row.last_used ? new Date(row.last_used).toISOString() : null,
    }));
  }
  const disconnect = db.transaction((identity, id) => {
    const removed = db.prepare('DELETE FROM mcp_grants WHERE member = ? AND id = ?').run(identity, id);
    if (!removed.changes) throw new AppError('Connection not found', 404);
    for (const table of ['oauthAccessToken', 'oauthRefreshToken', 'oauthConsent']) {
      db.prepare('DELETE FROM ' + table + ' WHERE referenceId = ? AND userId = ?').run(id, identity);
    }
    receipts.revoke('oauth', id);
  });
  function current(access) {
    const row = db.prepare(`SELECT a.scopes, g.deadline FROM mcp_grants g JOIN oauthConsent a
      ON a.referenceId = g.id AND a.userId = g.member AND a.clientId = g.client
      WHERE g.id = ? AND g.member = ? AND g.client = ? AND g.deadline > ?`)
      .get(access.connectionId, access.identity, access.clientId, Date.now());
    if (!row) return null;
    const approved = JSON.parse(row.scopes);
    const scopes = access.scopes.filter(scope => allScopes.includes(scope) && approved.includes(scope));
    const result = principal(accounts, access.identity, scopes, 'oauth', access.connectionId,
      Math.min(access.expiresAt, Math.floor(row.deadline / 1000)));
    return result && { ...result, clientId: access.clientId };
  }
  async function verify(token) {
    if (!config.mcp) return null;
    let result;
    try { result = await auth.api.validateMcpToken({ body: { token } }); }
    catch (error) {
      if (error.body?.error === 'invalid_token') return null;
      throw error;
    }
    if (!result.active || result.cnf || result.token_type?.toLowerCase() !== 'bearer' || !result.grant_id || !result.sub ||
        !result.client_id || result.iss !== config.baseURL + '/api/auth' || result.aud !== resource) return null;
    const access = current({
      connectionId: result.grant_id, identity: result.sub, clientId: result.client_id,
      scopes: result.scope.split(' '), expiresAt: result.exp,
    });
    if (access) db.prepare('UPDATE mcp_grants SET last_used=? WHERE id=?').run(Date.now(), access.connectionId);
    return access;
  }
  return { verify, current, list, disconnect, pending: grants.pending, setLifetime };
}

module.exports = { createConnections };
