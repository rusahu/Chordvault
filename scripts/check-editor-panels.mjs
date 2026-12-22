import assert from 'node:assert/strict';
import { launchBrowser, newAppContext } from './lib/browser.mjs';
import { scriptCredentials, signIn } from './lib/session.mjs';

const base = process.env.CV_CHECK_BASE || 'http://localhost:3118';
const songId = process.env.CV_CHECK_SONG_ID || '2';
const account = await signIn(base, scriptCredentials());
const browser = await launchBrowser();
try {
  for (const theme of ['light', 'dark']) {
    const context = await newAppContext(browser, {
      account, storage: { cv_theme: theme }, viewport: { width: 390, height: 844 },
      hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(`${base}/#song/${songId}`);
    await page.locator('.lyrics:not(:empty)').first().waitFor();
    await page.getByRole('button', { name: /Edit$/ }).first().click();
    const content = page.locator('.cm-content');
    await content.waitFor();
    const originalNode = await content.elementHandle();
    // Read CodeMirror's live state through its DOM tile, never modify the editor via test internals.
    const state = () => content.evaluate(el => {
      const view = el.cmTile.root.view;
      return { text: view.state.doc.toString(), selection: view.state.selection.toJSON() };
    });
    await page.waitForFunction(() => document.querySelector('.cm-content')?.cmTile?.root?.view.state.doc.toString().includes('{title:'));
    const before = await state();
    const jump = page.getByRole('button', { name: 'Jump to chart' });
    const jumpAndCheck = async expected => {
      await jump.tap();
      await page.waitForFunction(() => {
        const editor = document.querySelector('.cm-content');
        if (editor !== document.activeElement) return false;
        const view = editor.cmTile.root.view;
        const cursor = view.coordsAtPos(view.state.selection.main.head);
        const actionBar = document.querySelector('.editor-action-bar').getBoundingClientRect();
        const chordBar = document.querySelector('.cm-editor-wrap .chord-bar').getBoundingClientRect();
        return cursor && cursor.top >= Math.max(actionBar.bottom, chordBar.bottom) && cursor.bottom <= innerHeight;
      });
      assert(await content.evaluate((el, original) => el === original, originalNode));
      assert.deepEqual(await state(), expected);
    };
    assert.equal(await content.evaluate(el => el === document.activeElement), false);
    await jump.waitFor();
    assert((await jump.boundingBox()).height >= 44);
    await jumpAndCheck(before);
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.insertText('\n[C]Test grace 恩典');
    await page.keyboard.press('Shift+ArrowLeft');
    const edited = await state();
    assert(edited.text.endsWith('[C]Test grace 恩典'));
    const editTab = page.getByRole('tab', { name: 'Edit', exact: true });
    const previewTab = page.getByRole('tab', { name: 'Preview', exact: true });
    await previewTab.click();
    assert.equal(await content.isVisible(), false);
    await page.waitForFunction(() => document.querySelector('.editor-preview-wrap')?.textContent.includes('Test grace') && document.querySelector('.editor-preview-wrap')?.textContent.includes('恩典'));
    await content.evaluate(el => el.focus());
    assert.equal(await content.evaluate(el => el === document.activeElement), false);
    await previewTab.focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await editTab.getAttribute('aria-selected'), 'true');
    assert.deepEqual(await state(), edited);
    await previewTab.tap();
    await jumpAndCheck(edited);
    assert.equal(await editTab.getAttribute('aria-selected'), 'true');
    for (const [width, height] of [[1024, 844], [800, 1190], [1190, 800], [768, 844], [767, 844], [390, 844]]) {
      await page.setViewportSize({ width, height });
      assert.equal(await content.isVisible(), true);
      assert.equal(await jump.isVisible(), width < 768);
      assert.equal(await page.locator('.editor-preview-wrap').isVisible(), width >= 768);
      assert.equal(await page.locator('.cm-editor').count(), 1);
      assert(await content.evaluate((el, original) => el === original, originalNode));
      assert.deepEqual(await state(), edited);
      if (width === 767) await jumpAndCheck(edited);
    }
    await previewTab.tap();
    await page.getByText('Move chords', { exact: true }).tap();
    await page.locator('.move-chord').last().tap();
    await page.getByRole('button', { name: 'Move chord right' }).tap();
    const moved = await state();
    assert(moved.text.endsWith('T[C]est grace 恩典'));
    await jumpAndCheck(moved);
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal((await state()).text, edited.text);
    await page.keyboard.press('ControlOrMeta+z');
    assert.equal((await state()).text, before.text);
    await page.setViewportSize({ width: 767, height: 844 });
    const bar = page.locator('.editor-action-bar');
    if (theme === 'light') {
      await bar.getByRole('button', { name: 'Cancel' }).tap();
    } else {
      await page.route('**/api/songs/**', route => route.request().method() === 'GET'
        ? route.continue() : route.fulfill({ json: { id: Number(songId) } }));
      await page.keyboard.press('ControlOrMeta+End');
      await page.keyboard.insertText('\n[G]Saved draft');
      const save = page.waitForRequest(request => request.method() !== 'GET' && request.url().includes('/api/songs/'));
      await bar.getByRole('button', { name: /^Save( as my version)?$/ }).tap();
      assert((await save).postDataJSON().content.includes('[G]Saved draft'));
    }
    await content.waitFor({ state: 'detached' });
    await context.close();
    console.log(`PASS ${theme}: tabs, Jump to chart, cursor clearance, Move chords, rotation, undo and ${theme === 'light' ? 'Cancel' : 'Save'}`);
  }
} finally {
  await browser.close();
}
