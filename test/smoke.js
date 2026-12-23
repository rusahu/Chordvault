/* global window, localStorage, document, innerHeight, getComputedStyle */
const assert = require('node:assert/strict');
const { checkActionBar } = require('./action-bars');
const { launchBrowser } = require('../scripts/lib/browser.mjs');
const { signIn, scriptCredentials } = require('../scripts/lib/session.mjs');

async function authenticate(page, base) {
  const { user, cookies } = await signIn(base, scriptCredentials());
  await page.context().addCookies(cookies);
  await page.addInitScript(account => localStorage.setItem('cv_user', JSON.stringify(account)), user);
  return user;
}
const { setTimeout: sleep } = require('node:timers/promises');

// Composite the translucent badge over its actual ancestors before computing WCAG contrast.
async function textContrast(locator, pseudo = null) {
  return locator.evaluate((element, pseudo) => {
    const ctx = document.createElement('canvas').getContext('2d');
    function paint(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
    }
    function luminance() {
      const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, channel => {
        const v = channel / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return r * 0.2126 + g * 0.7152 + b * 0.0722;
    }
    const layers = [];
    for (let el = element; el; el = el.parentElement) layers.push(getComputedStyle(el).backgroundColor);
    layers.reverse().forEach(paint);
    const background = luminance();
    const style = getComputedStyle(element, pseudo);
    ctx.globalAlpha = Number(style.opacity);
    paint(style.color);
    const text = luminance();
    return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
  }, pseudo);
}

async function checkReadability(browser, baseUrl, theme) {
  const page = await browser.newPage({ colorScheme: theme, serviceWorkers: 'block' });
  page.setDefaultTimeout(7000);
  await authenticate(page, baseUrl);
  await page.addInitScript(theme => {

    localStorage.setItem('cv_theme', theme);
  }, theme);
  await page.route('**/api/songs/1', r => r.fulfill({ json: { id: 1, title: 'Test', content: '[C]Verse [G]one' } }));
  await page.route('**/api/settings/{languages,ocr-model,ocr-prompt,gemini-key}', r => r.fulfill({ json: { languages: [], models: [], model: '', defaultPrompt: '', prompt: null, hasKey: false } }));
  await page.goto(baseUrl + '/#song/1/edit');
  await page.getByRole('textbox', { name: 'Song chord chart' }).waitFor();
  await checkActionBar(page.locator('.editor-action-bar'));
  const hint = await textContrast(page.locator('input[type=url]'), '::placeholder');
  const badge = await textContrast(page.locator('.mantine-Badge-root').filter({ hasText: 'ChordPro' }));
  assert.ok(hint >= 4.5 && badge >= 4.5, theme + ' contrast for placeholder ' + hint + ' and ChordPro ' + badge);
  await page.goto(baseUrl + '/#settings');
  const keyLink = page.getByRole('link', { name: 'aistudio.google.com/apikey' });
  await keyLink.waitFor({ state: 'visible' });
  assert.equal(await keyLink.evaluate(el => getComputedStyle(el).textDecorationLine), 'underline');
  await page.close();
}

async function checkTabletFit(browser, baseUrl) {
  for (const route of ['song/1', 'setlist/1/play/0']) {
    for (const rows of [8, 46, 96]) await checkChartFit(browser, baseUrl, route, rows);
  }
  await checkChartFit(browser, baseUrl, 'setlist/1/play/0', 96, 390);
}

async function checkChartFit(browser, baseUrl, route, rows, width = 800) {
  const line = '[G]One [C]two [D]three\n';
  const first = rows === 46 ? line : '[G]' + '世界和平'.repeat(rows === 8 ? 5 : 10) + '\n';
  const chart = first + line.repeat(rows - 1);
  const song = { id: 1, title: 'Tablet chart', content: '{key: G}\n' + (rows === 96
    ? '{start_of_verse: Verse 1}\n' + chart + '{end_of_verse}\n\n{start_of_chorus: Chorus}\n' + line + '{end_of_chorus}'
    : chart) };
  const setlist = { id: 1, name: 'Tablet', entries: [
    { ...song, song_id: 1, entry_id: 1 },
    { ...song, song_id: 2, entry_id: 2, title: 'Next chart', content: line },
  ] };
  const page = await browser.newPage({
    viewport: { width, height: width === 800 ? 1190 : 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  await page.route('**/api/songs/1', r => r.fulfill({ json: song }));
  await page.route('**/api/songs/1/versions', r => r.fulfill({ json: [] }));
  await page.route('**/api/setlists/public/1', r => r.fulfill({ json: setlist }));
  await page.goto(baseUrl + '/#' + route);
  const sheet = page.locator('#chord-output');
  await sheet.locator('.lyrics:not(:empty)').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  if (rows === 8) {
    if (route === 'song/1') {
      await checkActionBar(page.locator('.song-toolbar'));
      await checkActionBar(page.locator('.transpose-bar'));
    } else {
      await checkActionBar(page.locator('.playback-topbar'));
      await checkActionBar(page.locator('.playback-dock'));
    }
  }
  const height = () => sheet.evaluate(el => el.scrollHeight);
  const longSong = rows === 96 && route === 'song/1';
  if (longSong) await page.getByRole('button', { name: 'Increase font size' }).tap();
  const before = await height();
  const fit = page.getByRole('button', { name: 'Fit', exact: true });
  await fit.tap();
  const after = await height();
  if (rows > 8) assert.ok(after < before, route + ' must reduce scrolling on long charts');
  const fits = await sheet.evaluate(el => {
    const dock = document.querySelector('.playback-dock');
    return el.getBoundingClientRect().bottom <= (dock?.getBoundingClientRect().top ?? innerHeight);
  });
  assert.equal(fits, rows !== 96, route + ' should fit the shorter chart above the controls');
  await fit.tap();
  assert.equal(await height(), after, route + ' must stay stable on a second tap');
  await page.getByText(fits ? 'This chart already fits.' : 'This chart still needs scrolling.').waitFor({ timeout: 3000 });
  assert.equal(await page.locator('.chord-sheet-wrap').evaluate(el => el.scrollWidth > el.clientWidth), false);
  assert.ok(await sheet.locator('.row').evaluateAll(lines => lines.every(row => row.scrollWidth <= row.clientWidth + 1)),
    route + ' lyrics must stay in their own column');
  if (rows === 8) {
    assert.ok(await sheet.locator('.lyrics').first().evaluate(el =>
      el.offsetHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1), 'Prefer an intact lyric when one column fits');
  }
  if (rows === 46) {
    for (const [width, height] of [[1190, 800], [639, 980], [640, 980], [800, 1190]]) {
      await page.setViewportSize({ width, height });
      await fit.tap();
      const columns = await sheet.evaluate(el => getComputedStyle(el).columnCount);
      assert.equal(columns, width < 640 ? 'auto' : '2', route + ' column count at ' + width);
      const wrap = page.locator('.chord-sheet-wrap');
      assert.ok(await wrap.evaluate(el => el.scrollWidth <= el.clientWidth), route + ' overflow at ' + width);
    }
    assert.equal(await height(), after, route + ' should recover its portrait layout after rotation');
  }
  if (rows === 96) {
    const headings = sheet.locator('h3.label');
    assert.equal(await headings.count(), 2);
    const ink = await sheet.locator('.lyrics:not(:empty)').first().evaluate(el => getComputedStyle(el).color);
    assert.ok(await headings.evaluateAll((nodes, color) => nodes.every(el => getComputedStyle(el).color === color), ink));
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    assert.ok(await sheet.locator('.lyrics:not(:empty)').last().evaluate(el =>
      el.getBoundingClientRect().bottom <= (document.querySelector('.playback-dock')?.getBoundingClientRect().top ?? innerHeight)));
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  if (longSong) {
    assert.equal(await page.evaluate(() => localStorage.getItem('cv_fontsize')), '1', 'Partial Fit changed the saved font');
    await page.getByRole('button', { name: 'Increase font size' }).tap();
    assert.equal(await page.evaluate(() => localStorage.getItem('cv_fontsize')), '-2', 'Manual adjustment starts at the displayed size');
  }
  if (rows === 96 && route.startsWith('setlist/')) {
    // Locator.tap waits for overlays to disappear. A real finger does not.
    const name = width === 390 ? 'Next Song' : 'Increase font size';
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    if (width === 390) await page.waitForURL(/play\/1/, { timeout: 1500 });
    else assert.ok(await height() > after, 'The Fit message blocked the font control');
    assert.equal(await page.evaluate(() => localStorage.getItem('cv_fontsize')), '0');
  }
  if (rows === 8 && route === 'song/1') {
    await page.setViewportSize({ width: 320, height: 640 });
    await checkActionBar(page.locator('#nav-links'), 4);
  }
  await page.close();
}

async function checkReordering(page, width) {
  const orders = [];
  await page.route('**/api/setlists/7/reorder', route => {
    orders.push(route.request().postDataJSON().entry_ids);
    return route.fulfill({ json: {} });
  });
  const grip = page.getByRole('button', { name: 'Move Repeated (2)', exact: true });
  const first = page.getByRole('button', { name: 'Move Repeated (1)', exact: true });
  if (width === 800) await grip.tap();
  else await grip.press('Enter');
  const up = page.getByRole('menuitem', { name: 'Move up' });
  await up.waitFor();
  assert.deepEqual(orders, []);
  if (width === 800) await up.tap();
  else await up.press('Enter');
  await page.getByText('Repeated moved to position 1 of 2').waitFor();
  assert.deepEqual(orders, [[32, 31]]);
  assert.ok(await first.evaluate(button => button === document.activeElement));

  if (width === 800) {
    const from = await first.boundingBox();
    const to = await grip.boundingBox();
    const client = await page.context().newCDPSession(page);
    const send = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
    const center = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    await send('touchStart', [center(from)]);
    await send('touchMove', [center(to)]);
    await send('touchEnd', []);
    await client.detach();
  } else {
    await first.dragTo(grip);
  }
  await page.getByText('Repeated moved to position 2 of 2').waitFor();
  assert.deepEqual(orders, [[32, 31], [31, 32]]);
  assert.equal(await page.getByRole('menu').count(), 0);
}

async function checkDraft(browser, baseUrl, width) {
  const page = await browser.newPage({ viewport: { width, height: width === 800 ? 1190 : 900 }, hasTouch: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(7000);
  const user = await authenticate(page, baseUrl);
  const setlist = { id: 7, user_id: user.id, name: 'Practice', visibility: 'public', entries: [31, 32].map(entry_id => ({
    entry_id, song_id: 1, title: 'Repeated', content: '[C]Verse',
  })) };
  if (width === 1440) await page.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
  await page.route('**/api/setlists/7', r => r.fulfill({ json: setlist }));
  const list = baseUrl + '/#setlist/7';
  const playback = list + '/play?entry=31';
  await page.goto(list);
  const first = page.locator('.setlist-song-item .card-primary-action').first();
  await first.click({ trial: true });
  await checkActionBar(page.locator('.setlist-toolbar'), 4);
  await checkActionBar(page.locator('.setlist-song-item').first(), 5);
  await checkReordering(page, width);
  assert.ok(await first.evaluate(button => {
    const row = button.closest('.setlist-song-item').getBoundingClientRect();
    return document.elementFromPoint(row.left + 7, row.top + row.height / 2)?.closest('button') === button;
  }), 'The padded edge of the row must activate playback');
  await first.press(width === 800 ? 'Enter' : 'Space');
  await page.waitForURL(playback);
  await page.locator('.chord-sheet-wrap').click();
  await checkActionBar(page.locator('.playback-topbar'));
  await page.keyboard.press('e');
  const editor = page.getByLabel('Setlist chord sheet');
  await editor.waitFor();
  await checkActionBar(page.locator('.entry-editor-actions'), 3);
  await page.keyboard.insertText('draft');
  await page.getByRole('button', { name: 'Next Song' }).tap();
  await page.getByText('Keep editing').tap();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(page.url(), playback);
  assert.match(await editor.innerText(), /draft/);
  await editor.press('ControlOrMeta+z');
  assert.doesNotMatch(await editor.innerText(), /draft/);
  await editor.focus();
  await page.keyboard.insertText('draft');
  assert.match(await editor.innerText(), /draft/);
  const back = async discard => {
    const dialog = page.waitForEvent('dialog');
    const moved = page.goBack();
    const prompt = await dialog;
    assert.equal(prompt.type(), 'confirm');
    if (discard) await prompt.accept();
    else await prompt.dismiss();
    await moved;
  };
  await back(false);
  await page.waitForURL(playback);
  assert.match(await editor.innerText(), /draft/);
  await back(true);
  await page.locator('.setlist-song-item').first().waitFor();
  await page.goForward();
  await page.waitForURL(playback);
  await page.getByRole('button', { name: 'Next Song' }).tap();
  const second = list + '/play/1?entry=32';
  await page.waitForURL(second);
  const libraryWrites = [];
  page.on('request', request => {
    if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith('/api/songs')) libraryWrites.push(request.url());
  });
  await page.getByRole('button', { name: width === 800 ? 'More display options' : 'Edit song', exact: true }).tap();
  await checkActionBar(page.getByRole('menu'));
  await page.getByRole('menuitem', { name: 'Edit this setlist entry' }).tap();
  await editor.waitFor();
  await editor.focus();
  await page.keyboard.insertText('second ');
  await page.setViewportSize(width === 800 ? { width: 1280, height: 800 } : { width: 800, height: 1190 });
  await page.locator(width === 800 ? '.playback-topbar:not(.compact)' : '.playback-topbar.compact').waitFor();
  assert.equal(await editor.innerText(), 'second [C]Verse');
  assert.equal(page.url(), second);
  await page.getByText('Move chords', { exact: true }).click();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('ArrowLeft');
  await page.getByText('Keep editing').tap();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(page.url(), second);
  const saved = [];
  await page.route('**/api/setlists/7/entries/*', r => {
    const request = r.request();
    saved.push([request.method(), new URL(request.url()).pathname, request.postDataJSON().content_override]);
    return r.fulfill({ json: { success: true } });
  });
  await page.getByRole('button', { name: 'Save to Setlist' }).tap();
  await editor.waitFor({ state: 'detached' });
  assert.deepEqual(libraryWrites, []);
  assert.deepEqual(saved, [['PUT', '/api/setlists/7/entries/32', 'second [C]Verse']]);
  const chart = page.locator('#chord-output');
  assert.match(await chart.innerText(), /second/);
  await chart.click();
  await page.keyboard.press('ArrowUp');
  await chart.locator('.chord').filter({ hasText: /C#|Db/ }).first().waitFor();
  const fit = page.getByRole('button', { name: 'Fit', exact: true });
  await fit.tap();
  await fit.tap();
  await page.getByRole('button', { name: 'Previous Song' }).tap();
  await page.waitForURL(playback);
  assert.doesNotMatch(await chart.innerText(), /second/);
  await chart.click();
  await page.keyboard.press('e');
  await editor.waitFor();
  await page.keyboard.insertText('unsaved ');
  for (const discard of [false, true]) {
    const prompt = page.waitForEvent('dialog');
    await page.evaluate(url => { window.location.hash = new URL(url).hash; }, second);
    const dialog = await prompt;
    assert.equal(dialog.type(), 'confirm');
    if (discard) await dialog.accept();
    else {
      await dialog.dismiss();
      await page.waitForURL(playback);
      assert.match(await editor.innerText(), /unsaved/);
    }
  }
  await editor.waitFor({ state: 'detached' });
  assert.match(await chart.innerText(), /second/);
  assert.equal(page.url(), second);

  await chart.click();
  await page.keyboard.press('e');
  await editor.waitFor();
  await editor.press('ControlOrMeta+a');
  await page.keyboard.insertText('[G (Em)]Amazing');
  await editor.press('Home');
  await editor.press('ArrowRight');
  await page.getByRole('button', { name: 'Change chord', exact: true }).tap();
  await page.getByRole('option', { name: 'Am', exact: true }).tap();
  assert.equal(await editor.innerText(), '[Am]Amazing');
  await page.close();
}

async function run() {
  const baseUrl = process.env.BASE_URL || 'http://localhost:3100';
  const browser = await launchBrowser(process.env.PLAYWRIGHT_CHANNEL);
  const page = await browser.newPage();
  const consoleErrors = [];
  const missingResources = [];
  const apiRequests = {};

  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      for (const key in apiRequests) {
        delete apiRequests[key];
      }
    }
  });

  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('/api/')) {
      apiRequests[url] = (apiRequests[url] || 0) + 1;
      if (apiRequests[url] > 3) {
        console.error(`[Browser Error]: Infinite request loop detected on ${url} (${apiRequests[url]} requests)`);
        consoleErrors.push(`Infinite request loop detected on ${url}`);
      }
    }
  });

  page.on('console', (msg) => {
    const text = msg.text();
    console.log(`[Browser Console ${msg.type()}]:`, text);
    const ignorable404 = text.includes('Failed to load resource') || text.includes('/locales/') || text.includes('favicon.ico');
    if (msg.type() === 'error' && !ignorable404) {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    console.error('[Browser PageError]:', err.stack || err.message);
    consoleErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() === 404) {
      console.log('[Browser 404]:', res.url());
      missingResources.push(res.url());
    }
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('#nav', { state: 'visible', timeout: 10000 });
  await page.waitForSelector('#app', { state: 'attached', timeout: 10000 });
  await checkActionBar(page.locator('#nav-links'));

  const appText = await page.locator('#app').innerText();
  if (!appText || !appText.trim()) {
    throw new Error('Main app container rendered empty content.');
  }

  // --- Local Setlist & Navigation Smoke Test ---
  console.log('Running Local Setlist Navigation Smoke Test...');
  
  // 1. Navigate to local setlists tab via navigation bar and tabs
  await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 10000 });
  await page.locator('#nav-links').getByRole('button', { name: 'Setlists', exact: true }).click();
  await page.getByText('My Setlists', { exact: true }).click();
  await page.waitForSelector('button:has-text("New Setlist")', { state: 'visible', timeout: 10000 });
  
  // 2. Open new setlist dialog
  const btn = page.locator('button:has-text("New Setlist")');
  console.log('Found button text:', await btn.innerText());
  await btn.click();
  
  // 3. Fill and Create
  await page.getByRole('dialog').getByRole('textbox', { name: 'Setlist name' }).fill('Smoke Test Local Setlist');
  await page.getByRole('button', { name: 'Create setlist', exact: true }).click();
  
  // 4. Verify we navigated to the setlist edit page
  await page.waitForURL(/.*#setlist\/local_\w+$/, { timeout: 10000 });
  const setlistUrl = page.url();
  console.log('Created local setlist at:', setlistUrl);
  
  // 5. Test Logo navigation (checks if we get stuck in a hash loop)
  await page.click('.nav-brand');
  await page.waitForURL(baseUrl + '/', { timeout: 5000 });
  await page.locator('#nav-links').getByRole('button', { name: 'Songs', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
  await page.locator('#setlist-name-input').waitFor({ state: 'hidden', timeout: 5000 });
  console.log('Logo navigation succeeded (hash cleared).');
  
  // 6. Go back to the setlist edit view
  const storageBefore = await page.evaluate(() => localStorage.getItem('cv_local_setlists'));
  console.log('localStorage before reload:', storageBefore);
  
  await page.goto(setlistUrl, { waitUntil: 'domcontentloaded', timeout: 10000 });
  
  const storageAfter = await page.evaluate(() => localStorage.getItem('cv_local_setlists'));
  console.log('localStorage after reload:', storageAfter);
  
  console.log('Navigated to setlistUrl, current URL:', page.url());
  try {
    await page.waitForSelector('button:has-text("Add Song")', { state: 'visible', timeout: 5000 });
  } catch (err) {
    console.log('Timeout waiting for Add Song. Current URL:', page.url());
    console.log('Body HTML:', await page.locator('body').innerHTML());
    throw err;
  }
  
  // 7. Add a song if any exist
  // Separate anonymous navigation phases across the production 10 requests / 5 seconds burst window.
  await sleep(5100);
  const songsResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/songs/public');
  try {
    await page.click('button:has-text("Add Song")', { timeout: 5000 });
  } catch (err) {
    console.log('Timeout clicking Add Song. Current URL:', page.url());
    console.log('Body HTML:', await page.locator('body').innerHTML());
    throw err;
  }
  const picker = page.getByRole('dialog', { name: 'Add a Song', exact: true });
  await picker.waitFor({ state: 'visible', timeout: 5000 });
  const songsResult = await songsResponse;
  if (!songsResult.ok()) throw new Error(`Public song picker request failed: HTTP ${songsResult.status()}`);
  const publicSongs = await songsResult.json();
  await checkActionBar(picker.locator('.search-row'));
  const songCards = picker.locator('.song-card .card-primary-action');
  const songCount = publicSongs.length;
  if (songCount > 0) {
    console.log(`Found ${songCount} public songs in picker. Adding the first one...`);
    const versionsResponse = publicSongs[0].version_count > 1
      ? page.waitForResponse(response => /\/api\/songs\/\d+\/versions$/.test(new URL(response.url()).pathname) && response.status() === 200)
      : null;
    await songCards.first().click();
    if (versionsResponse) {
      await versionsResponse;
      await picker.locator('select').selectOption({ index: 1 });
    }
    
    // Wait for modal to close and song list to show
    await page.waitForSelector('.setlist-song-item', { state: 'visible', timeout: 5000 });
    
    await checkActionBar(page.locator('.setlist-toolbar'), 3);

    // 8. Click the song in the setlist to play it
    await page.locator('.setlist-song-item').first().click();
    await page.waitForURL(/#setlist\/local_\w+\/play(?:\/\d+)?$/, { timeout: 5000 });
    await checkActionBar(page.locator('.playback-topbar'));
    console.log('Play navigation succeeded.');
    
    // 9. Exit the player
    await page.click('button.btn-exit');
    await page.waitForURL(/.*#setlist\/local_\w+$/, { timeout: 5000 });
    console.log('Exit navigation succeeded.');
  } else {
    console.log('No public songs available. Closing picker...');
    await picker.locator('button.mantine-Modal-close').click();
    await picker.waitFor({ state: 'hidden', timeout: 5000 });
  }

  // 10. Clean up (Delete the local setlist)
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const confirmation = page.getByRole('dialog').filter({ hasText: 'Delete this setlist?' });
  await confirmation.getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.waitForURL(baseUrl + '/#public-setlists', { timeout: 5000 });
  console.log('Cleaned up smoke test local setlist.');
  
  // 11. Test Sign In Page Navigation
  console.log('Testing Sign In page navigation...');
  const signInButton = page.locator('#nav-links').getByRole('button', { name: 'Sign in', exact: true });
  await signInButton.waitFor({ state: 'visible', timeout: 10000 });
  await signInButton.click();
  await page.waitForSelector('#auth-submit', { state: 'visible', timeout: 10000 });

  const unexpected404 = missingResources.filter((url) => {
    if (url.endsWith('/favicon.ico')) return false;
    if (/\/locales\/[a-zA-Z-]+\.json$/.test(url)) return false;
    return true;
  });

  if (consoleErrors.length > 0 || unexpected404.length > 0) {
    throw new Error(`Console errors found:\n${consoleErrors.join('\n')}\nUnexpected 404 resources:\n${unexpected404.join('\n')}`);
  }

  await checkTabletFit(browser, baseUrl);
  for (const theme of ['light', 'dark']) await checkReadability(browser, baseUrl, theme);
  await checkDraft(browser, baseUrl, 800);
  await checkDraft(browser, baseUrl, 1440);
  await browser.close();
  console.log('Smoke test passed.');
}

run().catch((err) => {
  console.error(err.stack || err.message || String(err));
  process.exit(1);
});
