const { z } = require('zod');
const User = require('./models/user');
const { AppError } = require('./errors');
const { checkPassword } = require('./auth');
const { LIMITS } = require('./constants');
const { CREDENTIALS_REQUIRED, assertValid, validateUserCredentials } = require('./validation');
const { denied } = require('./membership');
const { providerHeaders, forwardCookies, issuedSession, publicSession } = require('./browserSession');

const invalid = () => new AppError('Invalid username or password', 401);
function requirePassword(config) {
  if (!config.password) throw new AppError('Password sign-in is disabled', 403);
}

function createPasswords({ config, auth, memberships, enrollment, context }) {
  async function register(req, res, create, proof) {
    requirePassword(config);
    const { password } = req.body;
    const username = proof ? proof.username : req.body.username?.trim();
    assertValid(validateUserCredentials(username, password));
    if (proof && !await checkPassword(password, proof.hash)) throw denied();
    if (!proof && User.findByUsername(username)) throw new AppError('Username already taken', 400, 'DUPLICATE');
    const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
    if (!z.email().safeParse(email).success) throw new AppError('A valid email is required', 400);
    const response = await auth.api.signUpEmail({
      headers: req.headers ? providerHeaders(req) : {}, asResponse: true,
      body: { username, email, name: username, password },
    });
    if (!response.ok) throw new AppError('This username or email is unavailable', 400);
    const { user, session } = await issuedSession(auth, response);
    let member;
    try {
      member = memberships.attach(user.id, () => create(username, '!'), proof);
    } catch (err) {
      await context.internalAdapter.deleteUser(user.id);
      throw err;
    }
    if (res) {
      forwardCookies(res, response);
      res.json(publicSession(member, session, config.password));
    } else {
      await context.internalAdapter.deleteUserSessions(user.id);
    }
    return member;
  }

  async function login(req, res) {
    requirePassword(config);
    const { username, password } = req.body;
    if (typeof username !== 'string' || typeof password !== 'string') throw new AppError(CREDENTIALS_REQUIRED, 400);
    if (password.length > LIMITS.PASSWORD_MAX) throw invalid();
    const user = User.findByUsername(username.trim());
    const member = user && memberships.byMember(user.id);
    if (!member) {
      if (!await checkPassword(password, user?.password_hash) || !user || user.username === '_system') throw invalid();
      if (user.disabled) throw new AppError('Account is disabled. Contact an administrator.', 403);
      const credential = config.google ? await context.password.hash(password) : undefined;
      if (credential && !await context.password.verify({ password, hash: credential })) throw denied();
      enrollment.issue(res, { id: user.id, username: user.username, hash: user.password_hash, credential });
      return res.json({ enrollment: true, username: user.username, google: !!config.google });
    }
    const response = await auth.api.signInEmail({
      headers: providerHeaders(req), asResponse: true, body: { email: member.email, password },
    });
    if (!response.ok) throw invalid();
    const { session, user: signedIn } = await issuedSession(auth, response);
    if (signedIn.id !== member.identity) throw denied();
    const current = publicSession(memberships.byIdentity(signedIn.id), session, config.password);
    forwardCookies(res, response);
    res.json(current);
  }

  async function change(req, res) {
    requirePassword(config);
    const { current_password, new_password } = req.body;
    const response = await auth.api.changePassword({
      headers: providerHeaders(req), asResponse: true,
      body: { currentPassword: current_password, newPassword: new_password, revokeOtherSessions: true },
    });
    if (!response.ok) throw new AppError('Current password is incorrect', 400);
    const { session, user } = await issuedSession(auth, response);
    forwardCookies(res, response);
    res.json(publicSession(memberships.byIdentity(user.id), session, config.password));
  }

  async function reset(id, password) {
    requirePassword(config);
    const member = memberships.byMember(id);
    if (!member) {
      const { setPassword } = require('./auth');
      return setPassword(id, password);
    }
    const adapter = context.internalAdapter;
    if (!await adapter.findCredentialAccount(member.identity)) throw new AppError('This account uses Google sign-in', 400);
    await adapter.updatePassword(member.identity, await context.password.hash(password));
    await adapter.deleteUserSessions(member.identity);
  }

  return { register, login, change, reset };
}

module.exports = { createPasswords, requirePassword };
