const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');

test('startup preserves a pending v1.34.0 correction and requires an explicit arrangement', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'chordvault-upgrade-'));
  t.after(() => fs.rmSync(directory, { recursive: true }));
  process.env.DB_PATH = path.join(directory, 'legacy.db');
  const legacy = new Database(process.env.DB_PATH);
  legacy.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT,
      role TEXT DEFAULT 'user', disabled INTEGER DEFAULT 0, gemini_api_key TEXT, gemini_prompt TEXT,
      preferred_languages TEXT, gemini_model TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE songs (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      title TEXT, artist TEXT DEFAULT '', key TEXT, content TEXT, visibility TEXT DEFAULT 'public',
      parent_id INTEGER REFERENCES songs(id) ON DELETE SET NULL, youtube_url TEXT, format_detected TEXT,
      bpm INTEGER, tags TEXT, language TEXT DEFAULT '', status TEXT DEFAULT 'active', content_hash TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO users (id, username, password_hash) VALUES (1, 'root', 'x'), (2, 'alternate', 'x'), (3, 'singer', 'x');
    UPDATE users SET gemini_api_key = 'old-ciphertext', gemini_prompt = 'custom', gemini_model = 'old',
      preferred_languages = 'en,zh' WHERE id = 1;
    INSERT INTO songs (id, user_id, title, content, parent_id, status) VALUES
      (1, 1, 'Root', '[C]Original', NULL, 'active'),
      (2, 2, 'Alternate', '[F]Alternate', 1, 'active'),
      (3, 3, 'Correction', '[G]Corrected', 1, 'pending');
  `);
  legacy.close();
  const { db } = require('../lib/db');
  const Song = require('../lib/models/song');
  try {
    assert.deepEqual(db.pragma('table_info(users)').filter(c => c.name.startsWith('gemini_')), []);
    assert.deepEqual(db.prepare('SELECT username, preferred_languages FROM users WHERE id = 1').get(),
      { username: 'root', preferred_languages: 'en,zh' });
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    const reviewer = { id: 1, role: 'owner' };
    assert.throws(() => Song.approveCorrection(3, reviewer), { status: 409 });
    const [correction] = Song.getCorrections(1, reviewer);
    assert.deepEqual([correction.id, correction.username, correction.content, correction.needs_target], [3, 'singer', '[G]Corrected', true]);
    Song.approveCorrection(3, reviewer, 2);
    assert.equal(Song.findById(1).content, '[C]Original');
    assert.equal(Song.findById(2).content, '[G]Corrected');
    assert.equal(Song.findById(3), undefined);
  } finally { db.close(); }
});
