const { db } = require('./db');
const { createIdentityProvider } = require('./betterAuth');
const { createMemberships } = require('./membership');
const { createEnrollment } = require('./enrollment');
const { createGoogleEnrollment } = require('./googleEnrollment');
const { createPasswords } = require('./accountPasswords');
const { createSessionResolver } = require('./browserSession');
const { AppError } = require('./errors');
const { DEMO_MODE } = require('./demo');

function accountConfig(env = process.env) {
  const password = DEMO_MODE || env.AUTH_PASSWORD_ENABLED !== 'false';
  const google = !DEMO_MODE && env.AUTH_GOOGLE_ENABLED === 'true'
    ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } : undefined;
  if (!password && !google) throw new Error('Enable at least one sign-in method');
  if (google && (!google.clientId || !google.clientSecret)) throw new Error('Missing Google OAuth client credentials');
  const baseURL = new URL(env.BETTER_AUTH_URL || 'http://localhost:' + (env.PORT || 3100));
  if (baseURL.protocol !== 'https:' && !(baseURL.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(baseURL.hostname))) {
    throw new Error('BETTER_AUTH_URL must use HTTPS outside localhost');
  }
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32 || secret === env.JWT_SECRET) throw new Error('Set a separate BETTER_AUTH_SECRET of at least 32 characters');
  const mcp = !DEMO_MODE && env.MCP_ENABLED === 'true';
  if (mcp && (env.MCP_ALLOWED_ORIGIN || baseURL.origin) !== baseURL.origin) throw new Error('MCP_ALLOWED_ORIGIN must match BETTER_AUTH_URL');
  return { password, google, secret, baseURL: baseURL.origin, mcp };
}

async function createAccounts(config = accountConfig()) {
  const grants = require('./mcp/grants').createGrants(db, { autoOpen: true, resource: config.baseURL + '/mcp' });
  const auth = await createIdentityProvider(db, { ...config, manageTokens: true, grants: config.mcp ? grants : undefined });
  const memberships = createMemberships();
  if (!config.password && memberships.pending()) throw new Error('Complete Google sign-in for all active accounts before disabling passwords');
  const context = await auth.$context;
  const enrollment = createEnrollment(config.baseURL);
  const services = { config, auth, memberships, enrollment, context };
  const accounts = {
    ...services, passwords: createPasswords(services), google: createGoogleEnrollment(services),
    resolveSession: createSessionResolver(auth, memberships, config),
  };
  accounts.grants = require('./mcp/connections').createConnections(accounts, grants);
  if (DEMO_MODE) await enrollDemo(accounts);
  return accounts;
}

async function enrollDemo({ memberships, passwords }) {
  const { DEMO_ACCOUNT } = require('../shared/public-constants.json');
  const User = require('./models/user');
  const demo = User.findByUsername(DEMO_ACCOUNT.username);
  if (!demo || demo.role !== 'admin' || demo.disabled || memberships.byMember(demo.id)) return;
  await passwords.register({ body: { ...DEMO_ACCOUNT, email: 'demo@chordvault.invalid' } }, null, null, {
    id: demo.id, username: demo.username, hash: demo.password_hash, expires: Date.now() + 60000,
  });
}

function mountAccounts(app, accounts) {
  app.locals.accounts = accounts;
  app.locals.resolveSession = accounts.resolveSession;
  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/auth/')) res.set('Cache-Control', 'no-store');
    // A running v1 tab deletes its offline library on 401/403 before the new service worker takes over.
    if (/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/i.test(req.get('authorization') || '')) {
      throw new AppError('Reload ChordVault to finish upgrading your account.', 409, 'UPGRADE_REQUIRED');
    }
    if (req.get('authorization')) throw new AppError('Use your browser session for this endpoint', 401);
    if (!['GET', 'HEAD'].includes(req.method) && req.get('origin') !== accounts.config.baseURL) {
      throw new AppError('Invalid origin', 403);
    }
    next();
  });
  app.get('/api/auth/callback/google', accounts.google.callback);
}

module.exports = { accountConfig, createAccounts, mountAccounts };
