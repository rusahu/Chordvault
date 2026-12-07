/* global indexedDB */
const assert = require('node:assert/strict');

async function checkPlaybackSelection({ page, base, db, setDisconnected }) {
  await setDisconnected(false);
  const setlist = 24;
  const address = `${base}/#setlist/${setlist}`;
  const [a, b] = db.prepare('SELECT id,position FROM setlist_songs WHERE setlist_id=? ORDER BY position').all(setlist);
  const position = db.prepare('UPDATE setlist_songs SET position=? WHERE id=?');
  const remove = db.prepare('DELETE FROM setlist_songs WHERE id=?');
  const insert = db.prepare('INSERT INTO setlist_songs (setlist_id,song_id,position,target_key,content_override) VALUES (?,?,?,?,?)');
  const extra = db.transaction(() => {
    position.run(1, a.id);
    position.run(0, b.id);
    return Number(insert.run(setlist, 125, 3, 'G', '[G]Second arrangement').lastInsertRowid);
  })();
  try {
    await page.goto(address);
    await page.locator('.setlist-song-item').first().filter({ hasText: '喜樂 測試' }).click();
    await page.getByRole('heading', { name: '喜樂 測試', exact: true }).waitFor();
    assert.equal(page.url(), address + '/play?entry=' + b.id);
    await page.getByRole('button', { name: 'Next Song', exact: true }).click();
    await page.locator('.chord-sheet-wrap').filter({ hasText: 'Setlist override' }).waitFor();
    assert.equal(page.url(), address + '/play/1?entry=' + a.id);

    await page.getByRole('button', { name: 'Exit playback' }).click();
    await page.locator('.setlist-song-item').last().click();
    await page.locator('.chord-sheet-wrap').filter({ hasText: 'Second arrangement' }).waitFor();
    assert.equal(page.url(), address + '/play/3?entry=' + extra);

    // Cold playback has no in-memory handoff. Resolve a new entry from the server.
    await page.reload();
    await page.locator('.chord-sheet-wrap').filter({ hasText: 'Second arrangement' }).waitFor();

    remove.run(extra);
    await page.goto(base + '/#settings');
    await page.getByRole('button', { name: 'Refresh now' }).click();
    await page.waitForFunction(({ setlist, extra }) => new Promise(resolve => {
      const request = indexedDB.open('chordvault-offline');
      request.onsuccess = () => {
        const db = request.result;
        const row = db.transaction('setlists').objectStore('setlists').get(setlist);
        row.onsuccess = () => { resolve(row.result && !row.result.entries.some(e => e.entry_id === extra)); db.close(); };
      };
    }), { setlist, extra });
    await page.goto(address + '/play?entry=' + extra);
    await page.getByRole('button', { name: 'Back to setlist', exact: true }).click();
    await page.locator('.setlist-song-item').first().waitFor();
    await setDisconnected(true);
    await page.goto(address + '/play?entry=' + b.id);
    await page.reload();
    await page.getByRole('heading', { name: '喜樂 測試', exact: true }).waitFor();
    console.log('Playback selected the displayed occurrence after a reorder, kept Next in order, and resolved fresh, removed and offline entry links.');
  } finally {
    db.transaction(() => { remove.run(extra); position.run(a.position, a.id); position.run(b.position, b.id); })();
    await setDisconnected(false);
  }
}

async function checkPlaybackEviction({ page, base, db, account }) {
  const title = 'Temporary playback chart';
  const chart = Number(db.prepare('INSERT INTO songs (user_id,title,content,visibility) VALUES (?,?,?,?)')
    .run(account, title, '[C]Song to withdraw', 'private').lastInsertRowid);
  const addEntry = db.prepare('INSERT INTO setlist_songs (setlist_id,song_id,position,target_key,content_override) VALUES (24,?,?,?,?)');
  addEntry.run(chart, 4, 'G', '[G]First temporary arrangement');
  addEntry.run(chart, 5, 'D', '[D]Second temporary arrangement');
  const editor = await page.context().newPage();
  try {
    await page.goto(base + '/#setlist/24');
    await page.locator('.setlist-song-item').filter({ hasText: title }).last().click();
    await page.locator('.chord-sheet-wrap').filter({ hasText: 'Second temporary arrangement' }).waitFor();
    await editor.goto(base + '/#song/' + chart + '/edit');
    await editor.getByRole('button', { name: 'More actions', exact: true }).click();
    await editor.getByRole('menuitem', { name: 'Delete song', exact: true }).click();
    await editor.getByRole('button', { name: 'Confirm', exact: true }).click();
    await page.getByRole('heading', { name: '[Private Song]', exact: true }).waitFor();
    assert.equal(await page.locator('.chord-sheet-wrap').count(), 0);
    await page.getByRole('button', { name: 'Previous Song' }).click();
    await page.getByRole('heading', { name: '[Private Song]', exact: true }).waitFor();
    assert.equal(await page.locator('.chord-sheet-wrap').count(), 0);
    console.log('Deleting a chart in another tab withdrew both open playback occurrences and their custom charts.');
  } finally {
    await editor.close();
    db.prepare('DELETE FROM songs WHERE id=?').run(chart);
  }
}

module.exports = { checkPlaybackSelection, checkPlaybackEviction };
