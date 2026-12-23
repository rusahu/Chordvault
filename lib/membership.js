const { db } = require('./db');
const User = require('./models/user');
const { AppError, handleDbError } = require('./errors');

const denied = () => new AppError('This sign-in cannot be linked. Start again.', 403);

function createMemberships() {
  db.exec(`CREATE TABLE IF NOT EXISTS memberships (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    identity TEXT UNIQUE NOT NULL REFERENCES user(id) ON DELETE CASCADE,
    google_login_at INTEGER
  );
  CREATE TRIGGER IF NOT EXISTS remove_member_identity BEFORE DELETE ON users BEGIN
    DELETE FROM apikey WHERE referenceId = (SELECT identity FROM memberships WHERE user_id = OLD.id);
    DELETE FROM user WHERE id = (SELECT identity FROM memberships WHERE user_id = OLD.id);
  END;
  CREATE TRIGGER IF NOT EXISTS revoke_member_sessions AFTER UPDATE OF disabled ON users WHEN NEW.disabled = 1 BEGIN
    DELETE FROM session WHERE userId = (SELECT identity FROM memberships WHERE user_id = NEW.id);
    DELETE FROM apikey WHERE referenceId = (SELECT identity FROM memberships WHERE user_id = NEW.id);
    DELETE FROM mcp_grants WHERE member = (SELECT identity FROM memberships WHERE user_id = NEW.id);
  END;`);
  const lookup = `SELECT u.id, u.username, u.role, u.disabled, u.display_name,
    m.identity, a.email, m.google_login_at,
    EXISTS (SELECT 1 FROM account WHERE userId = m.identity AND providerId = 'credential') AS has_password
    FROM memberships m JOIN users u ON u.id = m.user_id
    JOIN user a ON a.id = m.identity`;
  const find = column => db.prepare(lookup + ' WHERE ' + column + ' = ?');
  const byIdentity = find('m.identity');
  const byMember = find('m.user_id');
  const insert = db.prepare('INSERT INTO memberships(user_id, identity) VALUES (?, ?)');
  const google = db.prepare("SELECT 1 FROM account WHERE userId = ? AND providerId = 'google'");
  const markLogin = db.prepare('UPDATE memberships SET google_login_at = ? WHERE identity = ?');
  const incomplete = db.prepare(`SELECT COUNT(*) AS total FROM users u
    LEFT JOIN memberships m ON m.user_id = u.id
    WHERE u.disabled = 0 AND m.google_login_at IS NULL`);
  const attach = db.transaction((identity, create, proof) => {
    if (byIdentity.get(identity)) throw denied();
    const { id } = proof || create();
    const user = User.getFullById(id);
    if (!user || user.disabled || byMember.get(id) || (proof &&
        (proof.hash !== user.password_hash || proof.expires <= Date.now()))) throw denied();
    insert.run(id, identity);
    User.updatePassword(id, '!');
    return byMember.get(id);
  });
  return {
    byIdentity: identity => byIdentity.get(identity),
    byMember: id => byMember.get(id),
    hasGoogle: identity => !!google.get(identity),
    recordGoogleLogin: identity => markLogin.run(Date.now(), identity),
    pending: () => incomplete.get().total,
    attach(identity, create, proof) {
      try { return attach.immediate(identity, create, proof); }
      catch (err) { throw handleDbError(err, { uniqueMessage: 'Username already taken' }); }
    },
  };
}

module.exports = { createMemberships, denied };
