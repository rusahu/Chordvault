import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchBrowser, newAppContext } from './lib/browser.mjs';
import { signIn } from './lib/session.mjs';

const base = process.env.CV_SCREENSHOT_BASE || 'http://127.0.0.1:3108';
const songId = process.env.CV_SCREENSHOT_SONG_ID;
const setlistId = process.env.CV_SCREENSHOT_SETLIST_ID;
if (!songId || !setlistId) throw new Error('Set CV_SCREENSHOT_SONG_ID and CV_SCREENSHOT_SETLIST_ID to public sample records in the disposable local instance.');
const output = fileURLToPath(new URL('../docs/screenshots/', import.meta.url));
mkdirSync(output, { recursive: true });
const browser = await launchBrowser(process.env.CV_SCREENSHOT_BROWSER_CHANNEL);

const desktop = { width: 1180, height: 700 };
const phone = { width: 390, height: 844 };
const tablet = { width: 768, height: 1024 };
const lyrics = '.chord-sheet .lyrics:not(:empty)';

async function capture(filename, route, scheme, { viewport = desktop, user = null, ready = lyrics, prepare } = {}) {
  const touch = viewport.width < 1024;
  const context = await newAppContext(browser, {
    account: user, storage: { cv_theme: scheme }, viewport, isMobile: touch, hasTouch: touch, reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/' + route);
    await page.locator('html[data-mantine-color-scheme="' + scheme + '"]').waitFor();
    await page.locator(ready).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await prepare?.(page);
    await page.locator('.mantine-Notification-root').first().waitFor({ state: 'hidden' });
    if (errors.length) throw new Error(errors.join('\n'));
    await page.screenshot({ path: output + filename, animations: 'disabled' });
    console.log('Captured ' + filename);
  } finally {
    await context.close();
  }
}

async function fit(page) {
  await page.getByRole('button', { name: 'Fit', exact: true }).click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

try {
  const user = await signIn(base);
  const playback = '#setlist/' + setlistId + '/play';
  await capture('setlist-play.png', playback + '/1', 'dark', {
    viewport: { width: 1080, height: 680 },
    prepare: async page => {
      await fit(page);
      await page.getByRole('button', { name: 'Increase font size' }).click();
    },
  });
  await capture('tablet-setlist-play.png', playback, 'light', {
    viewport: tablet,
    prepare: async page => {
      await page.keyboard.press('n');
      await fit(page);
    },
  });
  await capture('setlist.png', '#setlist/' + setlistId, 'light', {
    user, ready: '.setlist-song-item', viewport: { width: 1060, height: 760 },
  });
  await capture('song-editor.png', '#song/' + songId + '/edit', 'dark', {
    user, ready: '.editor-preview-wrap ' + lyrics, viewport: { width: 1180, height: 760 },
    prepare: page => page.locator('.editor-split').evaluate(editor => editor.scrollIntoView({ block: 'end' })),
  });
  await capture('mobile-song-view.png', '#song/' + songId, 'light', { viewport: phone });
  await capture('browse.png', '', 'dark', { ready: '.song-card', viewport: { width: 1040, height: 570 } });
} finally {
  await browser.close();
}
