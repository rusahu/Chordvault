/* global window, Response, indexedDB */
const assert = require('node:assert/strict');

async function checkOfflineEdits({ page, base, db, setDisconnected }) {
  const setlist = db.prepare('SELECT id,user_id,name FROM setlists WHERE id=23').get();
  const removed = db.prepare('SELECT id,user_id FROM setlists WHERE id=22').get();
  const other = db.prepare('SELECT id FROM users WHERE id <> ? LIMIT 1').get(removed.user_id);
  const setOwner = db.prepare('UPDATE setlists SET user_id=? WHERE id=?');
  await setDisconnected(false);
  try {
    await page.goto(base + '/#setlist/23');
    const title = page.locator('#setlist-name-input');
    await title.waitFor();
    await page.evaluate(() => {
      const fetch = window.fetch.bind(window);
      window.fetch = (url, options) => url === '/api/offline-library'
        ? Promise.resolve(new Response('Refresh interrupted', { status: 503 }))
        : fetch(url, options);
    });
    await title.fill('Setlist renamed on this device');
    await title.press('Enter');
    await page.getByRole('status').filter({ hasText: 'Recent changes are waiting for a library refresh.' }).waitFor();
    assert.equal(db.prepare('SELECT name FROM setlists WHERE id=23').get().name, 'Setlist renamed on this device');

    setOwner.run(other.id, removed.id);
    await page.goto(base + '/#setlist/22');
    await page.waitForFunction(() => new Promise(resolve => {
      const open = indexedDB.open('chordvault-offline');
      open.onsuccess = () => {
        const db = open.result;
        const row = db.transaction('setlists').objectStore('setlists').get(22);
        row.onsuccess = () => { resolve(!row.result); db.close(); };
      };
    }));
    await setDisconnected(true);
    const cold = await page.context().newPage();
    try {
      await cold.goto(base + '/#song/124');
      await cold.getByRole('heading', { name: 'Practice 124', exact: true }).waitFor();
      await cold.goto(base + '/#setlist/25/play');
      await cold.locator('.chord-sheet-wrap').filter({ hasText: 'Setlist override' }).waitFor();
    } catch (error) {
      console.error('Offline cold start:', cold.url(), await cold.locator('body').innerText());
      throw error;
    } finally { await cold.close(); }
    console.log('A failed post-save refresh and an inaccessible setlist preserved unrelated offline charts across a cold restart.');
  } finally {
    setOwner.run(removed.user_id, removed.id);
    db.prepare('UPDATE setlists SET name=? WHERE id=?').run(setlist.name, setlist.id);
    await setDisconnected(false);
    await page.goto(base + '/#settings');
    await page.reload();
    await page.getByRole('button', { name: 'Refresh now' }).click();
    await page.getByText(/127 songs.*25 setlists.*Last downloaded/).waitFor();
  }
}

module.exports = { checkOfflineEdits };
