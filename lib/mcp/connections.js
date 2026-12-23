const { symmetricEncrypt, symmetricDecrypt } = require('better-auth/crypto');
const { allScopes } = require('../../shared/mcpScopes.mjs');
const { db } = require('../db');
const { principal } = require('./access');
const { AppError } = require('../errors');
const receipts = require('../models/mcpWrite');

const clientScope = [...allScopes, 'offline_access'].join(' ');
const callback = 'https://claude.ai/api/mcp/auth_callback';

function createConnections(accounts, grants) {
  const { config, auth } = accounts;
  const resource = config.baseURL + '/mcp';
  db.exec(`CREATE TABLE IF NOT EXISTS mcp_clients (
    resource TEXT PRIMARY KEY, public_id TEXT NOT NULL, inspector TEXT NOT NULL
  )`);
  const clients = () => db.prepare('SELECT * FROM mcp_clients WHERE resource = ?').get(resource);
  let provisioning;
  async function register(headers) {
    const create = body => auth.api.adminCreateOAuthClient({ headers, body: { resources: [resource], ...body } });
    const client = await create({
      client_name: 'Claude', redirect_uris: [callback], scope: clientScope,
      token_endpoint_auth_method: 'none', require_pkce: true,
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
    });
    const inspector = await create({
      client_name: 'ChordVault MCP', grant_types: ['client_credentials'], response_types: [], token_endpoint_auth_method: 'client_secret_post',
    });
    const credentials = { client_id: inspector.client_id, client_secret: inspector.client_secret };
    const encrypted = await symmetricEncrypt({ key: config.secret, data: JSON.stringify(credentials) });
    db.prepare('INSERT INTO mcp_clients VALUES (?, ?, ?)').run(resource, client.client_id, encrypted);
    return client.client_id;
  }
  async function provision(headers) {
    if (!config.mcp) throw new AppError('MCP is disabled', 403);
    if (clients()) return clients().public_id;
    provisioning ??= register(headers).finally(() => { provisioning = undefined; });
    return provisioning;
  }
  const enabledBefore = () => db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'oauthConsent'").get();
  function list(identity) {
    if (!enabledBefore()) return [];
    return db.prepare(`SELECT g.id, c.name, a.scopes, a.createdAt, g.last_used
      FROM mcp_grants g JOIN oauthConsent a ON a.referenceId = g.id AND a.userId = g.member AND a.clientId = g.client
      JOIN oauthClient c ON c.clientId = g.client WHERE g.member = ? AND g.deadline > ?`).all(identity, Date.now()).map(row => ({
      id: row.id, name: row.name, scopes: JSON.parse(row.scopes), created_at: new Date(row.createdAt).toISOString(),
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
    const record = clients();
    if (!config.mcp || !record) return null;
    const data = await symmetricDecrypt({ key: config.secret, data: record.inspector });
    const result = await auth.api.oauth2Introspect({ body: { ...JSON.parse(data), token } });
    if (!result.active || result.token_type?.toLowerCase() !== 'bearer' || !result.grant_id || !result.sub ||
        result.client_id !== record.public_id || result.iss !== config.baseURL + '/api/auth' || result.aud !== resource) return null;
    const access = current({
      connectionId: result.grant_id, identity: result.sub, clientId: result.client_id,
      scopes: result.scope.split(' '), expiresAt: result.exp,
    });
    if (access) db.prepare('UPDATE mcp_grants SET last_used=? WHERE id=?').run(Date.now(), access.connectionId);
    return access;
  }
  return { verify, current, list, provision, disconnect, pending: grants.pending, clientId: () => clients()?.public_id };
}

module.exports = { createConnections };
