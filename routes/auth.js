const express = require('express');
const { isRegistrationAllowed } = require('../lib/db');
const User = require('../lib/models/user');
const Invite = require('../lib/models/invite');
const { requireAuth } = require('../lib/auth');
const { providerHeaders, forwardCookies } = require('../lib/browserSession');
const { requirePassword } = require('../lib/accountPasswords');
const { validateObjectBody, assertValid, validateUserCredentials, validatePassword } = require('../lib/validation');
const { LIMITS } = require('../lib/constants');
const { AppError } = require('../lib/errors');
const { DEMO_MODE, DEMO_DISABLED, blockInDemo } = require('../lib/demo');

async function assertTurnstile(token) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return;
  if (token) {
    const verified = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(10_000),
    }).then(res => res.json()).then(result => result.success === true, () => false);
    if (verified) return;
  }
  throw new AppError('Bot verification failed. Please try again.', 400);
}

function assertCanRegister(userCount) {
  if (userCount === 0) return;
  if (DEMO_MODE) throw new AppError(DEMO_DISABLED, 403);
  if (!isRegistrationAllowed()) throw new AppError('Registration is currently disabled', 403);
}

function createAuthRouter() {
  const router = express.Router();
  router.use(validateObjectBody);

  router.get('/config', (req, res) => {
    const { config } = req.app.locals.accounts;
    res.json({
      allowRegistration: isRegistrationAllowed() || User.count().count === 0,
      invitesEnabled: Invite.countPending() > 0, turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || null,
      demoMode: DEMO_MODE, passwordEnabled: config.password, googleEnabled: !!config.google,
    });
  });

  router.get('/session', requireAuth, (req, res) => res.json(req.user));

  router.post('/logout', requireAuth, async (req, res) => {
    const response = await req.app.locals.accounts.auth.api.signOut({ headers: providerHeaders(req), asResponse: true });
    forwardCookies(res, response);
    res.json({ success: true });
  });

  router.post('/login', (req, res) => req.app.locals.accounts.passwords.login(req, res));

  router.post('/enroll', (req, res) => {
    const { enrollment, passwords } = req.app.locals.accounts;
    return passwords.register(req, res, null, enrollment.consume(req, res));
  });

  async function registration(req, invite, google = false) {
    if (!invite) assertCanRegister(User.count().count);
    if (invite && DEMO_MODE) throw new AppError(DEMO_DISABLED, 403);
    await assertTurnstile(req.body.turnstile_token);
    const { code, username, password } = req.body;
    const inviteCode = typeof code === 'string' ? code.trim() : '';
    if (invite && !inviteCode) throw new AppError('Invite code is required', 400);
    if (invite && !Invite.findByCode(inviteCode)) throw new AppError(Invite.INVALID_INVITE, 400);
    if (google) {
      if (typeof username !== 'string' || username.trim().length < LIMITS.USERNAME_MIN || username.trim().length > LIMITS.USERNAME_MAX) {
        throw new AppError('Choose a valid username', 400);
      }
    } else assertValid(validateUserCredentials(username, password));
    const create = (name, hash) => invite ? Invite.redeem(inviteCode, name, hash) : User.register(name, hash, assertCanRegister);
    return google ? () => create(username.trim(), '!') : create;
  }

  router.post('/link-google', requireAuth, (req, res) => req.app.locals.accounts.google.link(req, res));

  router.post('/google', async (req, res) => {
    const create = req.body.intent === 'register' ? await registration(req, req.body.code != null, true) : undefined;
    return req.app.locals.accounts.google.start(req, res, create);
  });

  router.post(['/register', '/redeem-invite'], async (req, res) => {
    const { passwords, config } = req.app.locals.accounts;
    requirePassword(config);
    return passwords.register(req, res, await registration(req, req.path === '/redeem-invite'));
  });

  router.put('/password', blockInDemo, requireAuth, async (req, res) => {
    const { current_password, new_password } = req.body;
    if (typeof current_password !== 'string' || typeof new_password !== 'string' || !current_password || !new_password) throw new AppError('Current password and new password are required', 400);
    assertValid(validatePassword(new_password, 'New password'));
    return req.app.locals.accounts.passwords.change(req, res);
  });

  return router;
}

module.exports = { createAuthRouter };
