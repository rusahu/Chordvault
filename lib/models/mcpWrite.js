const { db } = require('../db');

db.exec(`CREATE TABLE IF NOT EXISTS mcp_write_receipts (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, connection TEXT NOT NULL, retry TEXT NOT NULL,
  digest TEXT NOT NULL, scopes TEXT NOT NULL, result TEXT NOT NULL, expires INTEGER NOT NULL,
  PRIMARY KEY(user_id, kind, connection, retry)
);
CREATE INDEX IF NOT EXISTS mcp_receipts_expiry ON mcp_write_receipts(expires);
CREATE TABLE IF NOT EXISTS mcp_write_audit (
  id INTEGER PRIMARY KEY, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, connection TEXT NOT NULL, tool TEXT NOT NULL,
  target TEXT NOT NULL, target_id INTEGER NOT NULL, entry_id INTEGER, source_id INTEGER
);`);

const find = db.prepare('SELECT * FROM mcp_write_receipts WHERE user_id=? AND kind=? AND connection=? AND retry=?');
const store = db.prepare('INSERT INTO mcp_write_receipts VALUES (?,?,?,?,?,?,?,?)');
const audit = db.prepare(`INSERT INTO mcp_write_audit(user_id,kind,connection,tool,target,target_id,entry_id,source_id)
  VALUES (?,?,?,?,?,?,?,?)`);
const purge = db.prepare('DELETE FROM mcp_write_receipts WHERE expires <= ?');
const revoke = db.prepare('DELETE FROM mcp_write_receipts WHERE kind=? AND connection=?');

function record(key, digest, scopes, result, tool, input) {
  store.run(...key, digest, JSON.stringify(scopes), JSON.stringify(result), Date.now() + 86400000);
  audit.run(...key.slice(0, 3), tool.name, tool.kind, result.id, result.entry_id ?? null,
    tool.copy ? input.source_id ?? input.id : null);
}

module.exports = {
  record, lookup: key => find.get(...key), purge: () => purge.run(Date.now()),
  revoke: (kind, id) => revoke.run(kind, id),
};
