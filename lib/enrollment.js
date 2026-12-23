const { randomBytes } = require('node:crypto');
const { parseCookies } = require('better-auth/cookies');
const { denied } = require('./membership');

const lifetime = 5 * 60 * 1000;

// The application runs in one process. A restart cancels unfinished browser flows.
function createEnrollment(baseURL) {
  const pending = new Map();
  const secure = baseURL.startsWith('https:');
  const name = secure ? '__Host-cv-enrollment' : 'cv-enrollment';
  const options = { path: '/', secure, httpOnly: true, sameSite: 'lax' };

  function issue(res, values) {
    const key = randomBytes(32).toString('base64url');
    const expires = values.expires ?? Date.now() + lifetime;
    const timer = setTimeout(() => pending.delete(key), Math.max(0, expires - Date.now()));
    timer.unref();
    pending.set(key, { ...values, expires, timer });
    res.cookie(name, key, { ...options, maxAge: expires - Date.now() });
  }

  function consume(req, res, state) {
    const key = parseCookies(req.headers.cookie || '').get(name);
    const entry = pending.get(key);
    if (!entry || entry.expires <= Date.now() || entry.state !== state) throw denied();
    pending.delete(key);
    clearTimeout(entry.timer);
    res.clearCookie(name, options);
    return entry;
  }

  return { issue, consume };
}

module.exports = { createEnrollment };
