import { createRequire } from 'node:module';

export const { DEMO_ACCOUNT } = createRequire(import.meta.url)('../../shared/public-constants.json');

/** The account a check script signs in as: CV_CHECK_USER / CV_CHECK_PASSWORD, else the demo account. */
export const scriptCredentials = () => ({
  username: process.env.CV_CHECK_USER || DEMO_ACCOUNT.username,
  password: process.env.CV_CHECK_PASSWORD || DEMO_ACCOUNT.password,
});

/** Keep HttpOnly cookies out of the account serialized into local storage. */
export async function signIn(base, { username, password } = DEMO_ACCOUNT, origin = new URL(base).origin) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(`Sign-in failed: ${res.status}`);
  const user = await res.json();
  if (!user.sessionId) throw new Error('Complete account enrollment before running browser checks');
  const cookies = res.headers.getSetCookie().map(line => {
    const [name, ...value] = line.split(';')[0].split('=');
    return { name, value: value.join('='), url: origin, httpOnly: true, secure: origin.startsWith('https:') };
  });
  return { user, cookies };
}
