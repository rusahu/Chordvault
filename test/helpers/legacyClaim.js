const { randomBytes } = require('node:crypto');
const { checkPassword } = require('../../lib/auth');

// Disposable enrollment exercise only. A restart abandons pending browser proofs.
function createClaimStore(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS test_claims (
    member INTEGER PRIMARY KEY REFERENCES users(id),
    identity TEXT UNIQUE NOT NULL REFERENCES user(id)
  )`);
  const pending = new Map();
  const lookup = db.prepare('SELECT identity FROM test_claims WHERE member = ?');
  const resolve = member => lookup.get(member)?.identity;
  const insert = db.prepare(`INSERT INTO test_claims(member, identity)
    SELECT u.id, a.userId FROM users u JOIN account a ON a.userId = ?
    JOIN user b ON b.id = a.userId
    WHERE u.id = ? AND u.disabled = 0 AND u.password_hash = ?
      AND b.emailVerified = 1 AND a.providerId = 'google'
    ON CONFLICT DO NOTHING`);
  async function begin(username, password) {
    const user = db.prepare('SELECT id, password_hash, disabled FROM users WHERE username = ?').get(username);
    if (!await checkPassword(password, user?.password_hash) || user.disabled || resolve(user.id)) return null;
    const proof = randomBytes(32).toString('base64url');
    pending.set(proof, { user, expires: Date.now() + 300000 });
    return proof;
  }

  function finish(proof, identity) {
    const claim = pending.get(proof);
    if (!claim || !identity?.emailVerified) return false;
    pending.delete(proof);
    if (Date.now() >= claim.expires) return false;
    return insert.run(identity.id, claim.user.id, claim.user.password_hash).changes === 1;
  }

  const member = db.prepare(`SELECT u.id, u.username, u.role FROM users u
    JOIN test_claims c ON c.member = u.id WHERE c.identity = ? AND u.disabled = 0`);
  const requireMember = auth => async (req, res, next) => {
    const session = await auth.api.getSession({ headers: req.headers });
    if (!session) return res.sendStatus(401);
    const user = member.get(session.user.id);
    if (!user) return res.sendStatus(403);
    req.user = user;
    next();
  };
  return { begin, finish, resolve, requireMember };
}

module.exports = { createClaimStore };
