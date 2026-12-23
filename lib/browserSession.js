const { AppError } = require('./errors');
const { denied } = require('./membership');

function providerHeaders(req) {
  return { cookie: req.headers.cookie || '', 'x-forwarded-for': req.ip, 'user-agent': req.get('user-agent') || '' };
}

function forwardCookies(res, response) {
  for (const cookie of response.headers.getSetCookie()) res.append('Set-Cookie', cookie);
}

async function issuedSession(auth, response) {
  const cookie = response.headers.getSetCookie().map(line => line.split(';')[0]).join('; ');
  const session = await auth.api.getSession({ headers: { cookie } });
  if (!session) throw denied();
  return session;
}

function publicSession(member, session, passwordEnabled) {
  if (!member) throw denied();
  if (member.disabled) throw new AppError('Account is disabled', 403, 'ACCOUNT_DISABLED');
  const { id, username, role, display_name } = member;
  return { id, username, role, passwordEnabled: passwordEnabled && !!member.has_password, displayName: display_name || username, sessionId: session.id };
}

function createSessionResolver(auth, memberships, config) {
  return async req => {
    const result = await auth.api.getSession({ headers: providerHeaders(req), query: { disableRefresh: true } });
    if (!result) return { status: 401, error: 'Authentication required' };
    const member = memberships.byIdentity(result.user.id);
    if (!member) return { status: 403, error: 'Enrollment required' };
    if (member.disabled) return { status: 403, error: 'Account is disabled', code: 'ACCOUNT_DISABLED' };
    const user = publicSession(member, result.session, config.password);
    if (config.google) user.googleStatus = member.google_login_at ? 'verified' : memberships.hasGoogle(member.identity) ? 'linked' : 'available';
    const expected = req.get('x-chordvault-session');
    if ((expected || !['GET', 'HEAD'].includes(req.method) || req.originalUrl.split('?')[0].toLowerCase().replace(/\/$/, '') === '/api/offline-library') && expected !== user.sessionId) {
      throw new AppError('Your sign-in changed. Reload and try again.', 409, 'SESSION_CHANGED');
    }
    return { user };
  };
}

module.exports = { providerHeaders, forwardCookies, issuedSession, publicSession, createSessionResolver };
