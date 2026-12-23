const bcrypt = require('bcryptjs');
const User = require('./models/user');
const { isAdminRole } = require('../shared/access.mjs');
const { AppError } = require('./errors');

const BCRYPT_ROUNDS = 10;

const AUTH_RESULT = Symbol('authResult');

function resolveAuth(req) {
  return req[AUTH_RESULT] ??= req.app.locals.resolveSession?.(req) ?? { status: 401, error: 'Authentication required' };
}

async function requireAuth(req, res, next) {
  const result = await resolveAuth(req);
  if (!result.user) throw new AppError(result.error, result.status, result.code);
  req.user = result.user;
  next();
}

function requireAdmin(req, res, next) {
  if (!isAdminRole(req.user.role)) throw new AppError('Admin access required', 403);
  next();
}

async function optionalAuth(req, res, next) {
  const result = await resolveAuth(req);
  if (result.user) req.user = result.user;
  next();
}

const viewerId = req => req.user?.id ?? 0;

function canManageSong(user, ownerId) {
  return !!user && (user.id === ownerId || isAdminRole(user.role));
}

function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

// Compared against when the username does not exist, so that case costs the same as a wrong password.
const missingUserHash = hashPassword('chordvault-missing-user');

async function checkPassword(password, hash) {
  return bcrypt.compare(password, hash ?? await missingUserHash);
}

async function setPassword(id, password) {
  User.updatePassword(id, await hashPassword(password));
}

module.exports = {
  resolveAuth,
  canManageSong,
  viewerId,
  isAdminRole,
  requireAuth,
  requireAdmin,
  optionalAuth,
  hashPassword,
  checkPassword,
  setPassword,
};
