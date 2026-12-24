process.env.DB_PATH = ':memory:';
const { db } = require('../../lib/db');
const Song = require('../../lib/models/song');

const insertUser = db.prepare("INSERT INTO users (username, password_hash) VALUES (?, 'x')");
const insertSong = db.prepare(`
  INSERT INTO songs (user_id, title, content, artist, visibility, status, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
`);

function addUser(name) {
  return insertUser.run(name).lastInsertRowid;
}

function addSong(userId, title, content, { artist = '', visibility = 'public', status = 'active', updatedAt = null } = {}) {
  return insertSong.run(userId, title, content, artist, visibility, status, updatedAt).lastInsertRowid;
}

function titles(q) {
  return Song.listPublic({ q }).map(row => row.title);
}

module.exports = { db, addUser, addSong, titles };
