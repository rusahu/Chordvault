const { createHash } = require('node:crypto');

function initializeRevisions(db) {
  for (const kind of ['song', 'setlist']) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${kind}_revisions (
      id INTEGER PRIMARY KEY REFERENCES ${kind}s(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS bump_${kind} AFTER UPDATE ON ${kind}s BEGIN
      INSERT INTO ${kind}_revisions VALUES (NEW.id, 1)
        ON CONFLICT(id) DO UPDATE SET revision = revision + 1;
    END;`);
  }
  for (const event of ['INSERT', 'UPDATE', 'DELETE']) {
    const rows = event === 'UPDATE' ? 'OLD.setlist_id, NEW.setlist_id' : event === 'DELETE' ? 'OLD.setlist_id' : 'NEW.setlist_id';
    db.exec(`CREATE TRIGGER IF NOT EXISTS bump_entries_${event} AFTER ${event} ON setlist_songs BEGIN
      INSERT INTO setlist_revisions SELECT id, 1 FROM setlists WHERE id IN (${rows})
        ON CONFLICT(id) DO UPDATE SET revision = revision + 1;
    END;`);
  }
}

function getRevision(kind, id) {
  if (!['song', 'setlist'].includes(kind)) throw new Error('Invalid revision type');
  const { db } = require('./db');
  const row = db.prepare(`SELECT revision FROM ${kind}s LEFT JOIN ${kind}_revisions USING(id) WHERE id = ?`).get(id);
  if (!row) return null;
  return createHash('sha256').update([kind, id, row.revision ?? 0].join('/')).digest('base64url');
}

module.exports = { initializeRevisions, getRevision };
