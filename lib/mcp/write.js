const { createHash } = require('node:crypto');
const { db } = require('../db');
const { getRevision } = require('../revisions');
const { AppError } = require('../errors');
const { currentPersonalToken } = require('./access');
const receipts = require('../models/mcpWrite');
const Song = require('../models/song');
const Setlist = require('../models/setlist');

function requireScopes(access, scopes) {
  if (!access || scopes.some(scope => !access.scopes.includes(scope))) {
    throw new AppError('This connection lacks a required permission', 403, 'INSUFFICIENT_SCOPE');
  }
}

function resource(user, kind, id, allowPublic = false) {
  if (!id) return null;
  const row = kind === 'song' ? Song.findById(id) : Setlist.findById(id, user.id) || (allowPublic && Setlist.findPublicById(id));
  if (!row || (kind === 'song' && row.status !== 'active') ||
      (row.user_id !== user.id && !(allowPublic && row.visibility === 'public'))) {
    throw new AppError('Resource not found', 404, 'NOT_FOUND');
  }
  return row;
}

function permissions(tool, input, current) {
  const required = [...tool.scopes];
  if (input.visibility === 'public' || (!tool.copy && current?.visibility === 'public')) {
    required.push(tool.kind + 's:publish');
  }
  if (tool.kind === 'setlist' && (input.entries?.length || input.visibility === 'public')) required.push('songs:read');
  return [...new Set(required)];
}

function replay(receipt, digest, access, tool, args) {
  if (receipt.digest !== digest) throw new AppError('Retry key already used for another request', 409, 'IDEMPOTENCY_CONFLICT');
  requireScopes(access, JSON.parse(receipt.scopes));
  const result = JSON.parse(receipt.result);
  if (tool.copy) resource(access.user, tool.kind, args.source_id ?? args.id, true);
  if (args.song_id) resource(access.user, 'song', args.song_id, true);
  for (const entry of args.entries || []) resource(access.user, 'song', entry.song_id, true);
  const saved = resource(access.user, tool.kind, result.id);
  if (saved.visibility === 'public') requireScopes(access, [tool.kind + 's:publish']);
  return result;
}

const run = db.transaction((accounts, previous, tool, input) => {
  const access = previous.connectionKind === 'pat' ? currentPersonalToken(accounts, previous) : accounts.grants.current(previous);
  requireScopes(access, tool.scopes);
  if (access.user.id !== previous.user.id) throw new AppError('Account changed', 403);
  const { idempotency_key, ...args } = input;
  const key = [access.user.id, access.connectionKind, access.connectionId, idempotency_key];
  const digest = createHash('sha256').update(JSON.stringify([tool.name, args])).digest('hex');
  receipts.purge();
  const prior = receipts.lookup(key);
  if (prior) return replay(prior, digest, access, tool, args);
  const id = args.id ?? args.setlist_id ?? args.source_id;
  const current = resource(access.user, tool.kind, id, tool.copy);
  const scopes = permissions(tool, args, current);
  requireScopes(access, scopes);
  if (current && getRevision(tool.kind, id) !== args.expected_revision) {
    throw new AppError('Fetch the latest version before editing', 409, 'REVISION_CONFLICT');
  }
  const result = tool.run(access, args, current);
  result.revision = getRevision(tool.kind, result.id);
  receipts.record(key, digest, scopes, result, tool, args);
  return result;
});

function runMcpWrite(accounts, access, tool, input) {
  return run.immediate(accounts, access, tool, input);
}

module.exports = { runMcpWrite, requireScopes, resource };
