const { betterAuth } = require('better-auth');
const { toNodeHandler } = require('better-auth/node');
const { username } = require('better-auth/plugins');
const { getMigrations } = require('better-auth/db/migration');
const { apiKey } = require('@better-auth/api-key');
const { oauthProvider } = require('@better-auth/oauth-provider');
const { LIMITS } = require('./constants');

function mcpPlugins(baseURL, grants, enabled) {
  const keys = apiKey({
      defaultPrefix: 'cv_pat_', requireName: true, maximumNameLength: 80,
      enableSessionForAPIKeys: false, rateLimit: { enabled: false },
      keyExpiration: { defaultExpiresIn: 90 * 86400 },
  });
  if (!enabled) return [keys];
  return [keys, oauthProvider({
      loginPage: '/login', consentPage: '/consent', disableJwtPlugin: true, codeExpiresIn: 300,
      scopes: [...require('../shared/mcpScopes.mjs').allScopes, 'offline_access'],
      resources: [{ identifier: new URL('/mcp', baseURL).href }],
      enforcePerClientResources: true, allowDynamicClientRegistration: false,
      postLogin: grants && {
        page: '/consent', shouldRedirect: () => false, consentReferenceId: grants.reference,
      },
      customAccessTokenClaims: ({ referenceId }) => ({ grant_id: referenceId }),
    }),
  ];
}

async function createIdentityProvider(database, { baseURL, secret, google, mcp = false, manageTokens = false, grants, logger }) {
  const options = {
    database, baseURL, secret, logger,
    hooks: grants ? { before: grants.before, after: grants.after } : undefined,
    emailAndPassword: {
      enabled: true, minPasswordLength: LIMITS.PASSWORD_MIN, maxPasswordLength: LIMITS.PASSWORD_MAX,
    },
    account: { accountLinking: { disableImplicitLinking: true, trustedProviders: [], allowDifferentEmails: false }, encryptOAuthTokens: true },
    socialProviders: google ? { google: {
      clientId: google.clientId, clientSecret: google.clientSecret,
      disableImplicitSignUp: true, requireEmailVerification: true, includeGrantedScopes: false,
    } } : {},
    plugins: [
      username({
        usernameNormalization: false, usernameValidator: name => name === name.trim(),
        minUsernameLength: LIMITS.USERNAME_MIN, maxUsernameLength: LIMITS.USERNAME_MAX,
      }),
      ...(mcp || manageTokens ? mcpPlugins(baseURL, grants, mcp) : []),
    ],
  };
  const migrations = await getMigrations(options);
  await migrations.runMigrations();
  const auth = betterAuth(options);
  await auth.$context;
  return auth;
}

function createAuthHandler(auth) {
  const handle = toNodeHandler(auth);
  return (req, res) => {
    // Better Auth expects a single address by default. Let Express resolve the trusted proxy chain.
    req.headers['x-forwarded-for'] = req.ip;
    return handle(req, res);
  };
}

module.exports = { createIdentityProvider, createAuthHandler };
