const { randomUUID, createHash } = require('node:crypto');
const { MCP_NO_EXPIRY } = require('../constants');
const { createAuthMiddleware, getSessionFromCtx, APIError } = require('better-auth/api');
const { getOAuthProviderApi, getOAuthProviderState } = require('@better-auth/oauth-provider');

function createGrants(db, { autoOpen = false, resource } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS mcp_grants (
    id TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE, client TEXT NOT NULL, last_used INTEGER,
    deadline INTEGER NOT NULL, UNIQUE(member, client)
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS mcp_pending (
    digest TEXT PRIMARY KEY, grant_id TEXT NOT NULL REFERENCES mcp_grants(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  )`);
  const current = db.prepare('SELECT id FROM mcp_grants WHERE member = ? AND client = ? AND deadline > ?');
  function open(member, client, deadline = MCP_NO_EXPIRY) {
    const now = Date.now();
    db.prepare('DELETE FROM mcp_grants WHERE deadline <= ?').run(now);
    db.prepare('INSERT OR IGNORE INTO mcp_grants(id, member, client, deadline) VALUES (?, ?, ?, ?)').run(randomUUID(), member, client, deadline);
  }
  function active(id, member, client) {
    return Boolean(id && current.get(member, client, Date.now())?.id === id);
  }
  async function reference({ user }) {
    const state = await getOAuthProviderState();
    const client = new URLSearchParams(state?.query).get('client_id');
    const grant = current.get(user.id, client, Date.now());
    if (!grant) throw new APIError('BAD_REQUEST', { error: 'invalid_grant' });
    return grant.id;
  }
  const digest = query => createHash('sha256').update(query).digest('hex');
  const after = createAuthMiddleware(async ctx => {
    if (!['/oauth2/authorize', '/oauth2/continue', '/sign-in/email'].includes(ctx.path)) return;
    const location = ctx.context.returned?.url || ctx.context.responseHeaders?.get('location');
    if (!location) return;
    const url = new URL(location, ctx.context.baseURL);
    if (url.pathname !== '/consent') return;
    const session = ctx.context.newSession || await getSessionFromCtx(ctx);
    const client = url.searchParams.get('client_id');
    const expires = Number(url.searchParams.get('exp')) * 1000;
    if (session && autoOpen) open(session.user.id, client, expires);
    const grant = session && current.get(session.user.id, client, Date.now());
    if (!grant) return;
    db.prepare('DELETE FROM mcp_pending WHERE expires <= ?').run(Date.now());
    db.prepare('INSERT OR IGNORE INTO mcp_pending VALUES (?, ?, ?)').run(
      digest(url.search.slice(1)), grant.id, expires);
  });
  const before = createAuthMiddleware(async ctx => {
    if (ctx.path === '/oauth2/authorize' && resource) {
      if (ctx.query?.resource !== resource || ctx.query?.code_challenge_method !== 'S256' || !ctx.query?.code_challenge) {
        throw new APIError('BAD_REQUEST', { error: 'invalid_request' });
      }
    }
    if (ctx.path === '/oauth2/consent') {
      const query = ctx.body?.oauth_query;
      if (typeof query !== 'string') throw new APIError('BAD_REQUEST', { error: 'invalid_request' });
      const session = await getSessionFromCtx(ctx);
      const client = new URLSearchParams(query).get('client_id');
      const grant = session && current.get(session.user.id, client, Date.now());
      const used = grant && db.prepare('DELETE FROM mcp_pending WHERE digest = ? AND grant_id = ? AND expires > ?')
        .run(digest(query), grant.id, Date.now());
      if (!used?.changes) throw new APIError('BAD_REQUEST', { error: 'invalid_grant' });
      return;
    }
    if (ctx.path !== '/oauth2/token') return;
    if (resource && ctx.body.resource !== resource) throw new APIError('BAD_REQUEST', { error: 'invalid_target' });
    const plugin = ctx.context.options.plugins.find(p => p.id === 'oauth-provider');
    const provider = getOAuthProviderApi(ctx, plugin.options, ctx.body.grant_type);
    const clientId = ctx.body.client_id ?? (await provider.authenticateClient()).clientId;
    if (ctx.body.grant_type === 'authorization_code' && ctx.body.code) {
      const id = await provider.hashToken(ctx.body.code, 'authorization_code');
      const record = await ctx.context.internalAdapter.findVerificationValue(id);
      // Let Better Auth handle missing codes, including its replay revocation.
      const code = record && JSON.parse(record.value);
      if (code && !active(code.referenceId, code.userId, clientId)) {
        throw new APIError('BAD_REQUEST', { error: 'invalid_grant' });
      }
      return;
    }
    if (ctx.body.grant_type !== 'refresh_token' || !ctx.body.refresh_token) return;
    const hash = await provider.hashToken(ctx.body.refresh_token, 'refresh_token');
    const row = db.prepare('SELECT referenceId, userId FROM oauthRefreshToken WHERE token = ? AND clientId = ?')
      .get(hash, clientId);
    if (!active(row?.referenceId, row?.userId, clientId)) throw new APIError('BAD_REQUEST', { error: 'invalid_grant' });
  });
  return {
    open, reference, active, before, after,
    pending(query, member) {
      return db.prepare(`SELECT g.id AS grantId, c.name FROM mcp_pending p JOIN mcp_grants g ON p.grant_id = g.id
        JOIN oauthClient c ON c.clientId = g.client WHERE NOT coalesce(c.disabled, 0)
        AND p.digest = ? AND g.member = ? AND p.expires > ? AND g.deadline > ?`).get(digest(query), member, Date.now(), Date.now());
    },
    close: (member, client) => db.prepare('DELETE FROM mcp_grants WHERE member = ? AND client = ?').run(member, client),
  };
}

module.exports = { createGrants };
