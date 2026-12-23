const { createEmailVerificationToken } = require('better-auth/api');
const { denied } = require('./membership');
const { providerHeaders, forwardCookies, issuedSession, publicSession } = require('./browserSession');
const { displayName } = require('./displayName');
const User = require('./models/user');

function createGoogleEnrollment({ config, enrollment, auth, memberships, context }) {
  const finishURL = config.baseURL + '/?signin=google#auth';
  const active = new Set();

  async function start(req, res, create) {
    const { intent } = req.body;
    if (!config.google || !['login', 'enroll', 'register'].includes(intent)) throw denied();
    const proof = intent === 'enroll' ? enrollment.consume(req, res) : undefined;
    if (proof && (!config.password || !proof.credential)) throw denied();
    if (intent === 'register' && !create) throw denied();
    return redirect(req, res, { intent, proof, create, expires: proof?.expires });
  }

  async function link(req, res) {
    const member = memberships.byMember(req.user.id);
    if (!config.google || !config.password || !member || member.disabled || memberships.hasGoogle(member.identity)) throw denied();
    return redirect(req, res, { intent: 'link', identity: member.identity, sessionId: req.user.sessionId });
  }

  async function redirect(req, res, attempt) {
    const { intent } = attempt;
    const start = intent === 'link' ? auth.api.linkSocialAccount : auth.api.signInSocial;
    const response = await start({
      headers: providerHeaders(req), asResponse: true,
      body: { provider: 'google', callbackURL: finishURL, disableRedirect: true, requestSignUp: intent === 'register' || intent === 'enroll' },
    });
    if (!response.ok) throw denied();
    const { url } = await response.json();
    const state = new URL(url).searchParams.get('state');
    if (!state) throw denied();
    enrollment.issue(res, { state, ...attempt });
    forwardCookies(res, response);
    res.json({ url });
  }

  async function attach(user, attempt) {
    const { id, email, name } = user;
    if (memberships.byIdentity(id) || active.has(id)) throw denied();
    active.add(id);
    try {
      const { proof, create } = attempt;
      if (proof) {
        const adapter = context.internalAdapter;
        if (await adapter.findCredentialAccount(id)) throw denied();
        await adapter.linkAccount({ providerId: 'credential', userId: id, accountId: id, password: proof.credential });
      }
      const member = memberships.attach(id, () => create(displayName({ googleName: name, email })), proof);
      if (!proof) User.updateDisplayName(member.id, displayName({ googleName: name, email }));
      return member;
    } catch (err) {
      if (!memberships.byIdentity(id)) await context.internalAdapter.deleteUser(id);
      throw err;
    } finally {
      active.delete(id);
    }
  }

  async function linkedMember(req, attempt) {
    const current = await auth.api.getSession({ headers: providerHeaders(req) });
    const member = memberships.byIdentity(attempt.identity);
    if (current?.session.id !== attempt.sessionId || current.user.id !== attempt.identity || !member || member.disabled) throw denied();
    return member;
  }

  async function finishLink(req, res, attempt) {
    const member = await linkedMember(req, attempt);
    if (!memberships.hasGoogle(member.identity)) throw denied();
    // Better Auth checks the verified Google address matches but retains the local verification flag.
    const token = await createEmailVerificationToken(config.secret, member.email, undefined, 300, { userId: member.identity });
    await auth.api.verifyEmail({ query: { token } });
    res.redirect('/#settings');
  }

  async function callback(req, res) {
    if (!config.google || typeof req.query.state !== 'string' || !req.query.state) throw denied();
    const attempt = enrollment.consume(req, res, req.query.state);
    if (attempt.intent === 'link') await linkedMember(req, attempt);
    const url = new URL('/api/auth/callback/google', config.baseURL);
    url.search = new URL(req.originalUrl, config.baseURL).search;
    const response = await auth.handler(new globalThis.Request(url, { headers: providerHeaders(req) }));
    const location = response.headers.get('location');
    if (location !== finishURL) {
      const error = location && new URL(location, config.baseURL).searchParams.get('error');
      if (attempt.intent === 'login' && error === 'signup_disabled') return res.redirect('/?signin=unlinked#auth');
      if (error === 'access_denied') return res.redirect('/?signin=cancelled#auth');
      return res.redirect('/?signin=failed#auth');
    }
    if (attempt.intent === 'link') return finishLink(req, res, attempt);
    const { user, session } = await issuedSession(auth, response);
    if (!user.emailVerified || !memberships.hasGoogle(user.id)) throw denied();
    const member = attempt.intent === 'login' ? memberships.byIdentity(user.id) : await attach(user, attempt);
    publicSession(member, session);
    if (attempt.intent === 'login') memberships.recordGoogleLogin(user.id);
    forwardCookies(res, response);
    res.redirect(finishURL);
  }
  return { start, link, callback };
}

module.exports = { createGoogleEnrollment };
