const assert = require('node:assert/strict');
const fs = require('node:fs');
// Run against npm run serve. Set PLAYWRIGHT_CORE and CHROMIUM_PATH to use local installations.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const origin = 'http://127.0.0.1:' + (process.argv[2] || 5193);
const reader = origin + '/drowned-heaven/';
const manifest = JSON.parse(fs.readFileSync('dist/drowned-heaven/public-3/manifest.json'));
const chapters = manifest.arcs.flatMap((arc) => arc.chapters);
const key = 'jasmantan.books.drowned-heaven.';
const counts = {};
const pass = (name) => { counts[name] = (counts[name] || 0) + 1; };
const errors = [];

async function opened(page, chapter) {
  await page.locator('.bk-chapter-heading').waitFor();
  const title = page.locator('.bk-chapter-heading h1');
  await title.filter({ hasText: chapter.title }).waitFor();
  assert.equal(await title.textContent(), chapter.title);
  assert.equal(await page.locator('.bk-chapter-heading span').textContent(), 'Chapter ' + chapter.number);
  assert.equal(await page.locator('.bk-prose article').getAttribute('id'), 'ch' + chapter.number);
}

function recordErrors(page, width) {
  page.on('pageerror', (error) => errors.push(width + ' pageerror ' + error.stack));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(width + ' console ' + msg.text() + ' at ' + msg.location().url);
  });
}

async function position(page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key + 'progress')), key);
}

async function settled(page) {
  await page.waitForFunction(() => {
    const image = document.querySelector('.bk-painting-opening .bk-painting-image');
    return image?.complete && image.naturalWidth > 0 && document.fonts.status === 'loaded';
  });
}

async function checkParagraph(page, blockId) {
  await settled(page);
  assert.equal(await page.locator('.bk-prose').evaluate((scroller) => {
    const line = scroller.getBoundingClientRect().top + scroller.clientHeight * .32;
    return [...scroller.querySelectorAll('p[data-block]')].find((p) => {
      const { top, bottom } = p.getBoundingClientRect();
      return top <= line && line < bottom;
    })?.dataset.block;
  }), blockId);
}

async function moveToParagraph(page, index, action) {
  return page.evaluate(async ({ key, index, action }) => {
    const progress = () => JSON.parse(localStorage.getItem(key + 'progress'));
    const scroller = document.querySelector('.bk-prose');
    const paragraphs = [...scroller.querySelectorAll('p[data-block]')].filter((p) => p.offsetHeight > 145);
    const target = paragraphs[index];
    const line = scroller.getBoundingClientRect().top + scroller.clientHeight * .32;
    scroller.scrollTop += target.getBoundingClientRect().top + 78 - line;
    scroller.dispatchEvent(new Event('scroll'));
    const pending = progress();
    if (!action) await new Promise(requestAnimationFrame);
    if (action === 'contents') document.querySelector('button[aria-label="Contents"]').click();
    if (action === 'back') document.querySelector('.bk-reader-top .bk-back').click();
    if (action === 'hidden') {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
    }
    if (action === 'pagehide') window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    const result = { top: scroller.scrollTop, block: target.dataset.block, pending, flushed: progress() };
    if (action === 'leave') location.assign('about:blank');
    return result;
  }, { key, index, action });
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    args: ['--disable-gpu'],
  });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1,
        hasTouch: width === 390, isMobile: width === 390, reducedMotion: 'reduce' });
      await context.addInitScript((key) => {
        if (location.protocol !== 'http:') return;
        if (!localStorage.getItem('reader-music-volume')) localStorage.setItem('reader-music-volume', '41');
        if (!localStorage.getItem(key + 'bookmarks')) {
          localStorage.setItem(key + 'bookmarks', JSON.stringify([{ chapterId: 'ch02', blockId: 'ch02-prose-8373eb9621fea432', offset: 0 }]));
        }
        window.playback = { contexts: 0, decoded: 0 };
        const Audio = window.AudioContext;
        window.AudioContext = class extends Audio {
          constructor() {
            super();
            window.playback.contexts++;
          }
          decodeAudioData(bytes) {
            return super.decodeAudioData(bytes).then((buffer) => {
              if (buffer.duration > 0) window.playback.decoded++;
              return buffer;
            });
          }
        };
      }, key);
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      recordErrors(page, width);

      await page.goto(reader + '#book');
      await page.getByRole('link', { name: 'Read chapter 1', exact: true }).waitFor();
      assert.equal(await page.getByRole('button', { name: /bookmark/i }).count(), 0);
      pass('book page with old manual bookmarks');

      for (const chapter of chapters) {
        await page.goto('about:blank');
        const response = await page.goto(reader + '#ch' + chapter.number);
        assert.equal(response.status(), 200);
        await opened(page, chapter);
        pass('legacy hashes');
      }
      console.log(width + ': 36 legacy hashes passed');

      await page.goto(reader + '#ch2');
      await opened(page, chapters[1]);
      const prose = page.locator('.bk-prose');
      const opening = page.locator('.bk-painting-opening .bk-painting-image');
      await settled(page);
      assert.ok((await opening.boundingBox()).height <= height * .56 + 1);
      const fits = await page.evaluate(() => {
        const controls = [...document.querySelectorAll('.bk-reader-top, .bk-reader-bottom, .bk-reader-top button, .bk-reader-bottom button')];
        return controls.every((control) => {
          const rect = control.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && rect.height >= 44;
        }) && document.querySelector('.bk-prose').scrollWidth <= innerWidth;
      });
      assert.ok(fits);
      pass('reader fit');

      const tools = page.getByRole('navigation', { name: 'Reader tools' }).getByRole('button');
      assert.deepEqual(await tools.evaluateAll((items) => items.map((item) => item.getAttribute('aria-label'))), ['Contents', 'Settings']);
      const buttons = await tools.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().width));
      assert.ok(Math.abs(buttons[0] - buttons[1]) <= 1);
      pass('reader tools');

      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'sepia', exact: true }).click();
      await page.getByRole('slider', { name: 'Text size' }).fill('23');
      assert.equal(await page.getByRole('slider', { name: 'Volume' }).inputValue(), '41');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#reader').getAttribute('data-theme'), 'sepia');
      pass('settings and migrated volume');

      await prose.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.bk-reader-top').isVisible(), false);
      assert.equal(await page.locator('.bk-reader-hairline').isVisible(), true);
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.bk-reader-top').isVisible(), true);
      pass('keyboard controls');

      await page.locator('.bk-painting-opening button').click();
      assert.equal(await page.getByRole('dialog', { name: 'Illustration' }).isVisible(), true);
      assert.equal(await page.locator('.bk-minimap').isVisible(), width === 390);
      await page.getByRole('button', { name: 'Close illustration' }).click();
      pass('illustration zoom');

      const previous = await position(page);
      const expected = await moveToParagraph(page, 0);
      assert.deepEqual(expected.pending, previous);
      assert.deepEqual(expected.flushed, previous);
      await page.waitForFunction(({ key, block }) => {
        const progress = JSON.parse(localStorage.getItem(key + 'progress'));
        return progress?.blockId === block && progress.offset > 0;
      }, { key, block: expected.block });
      const before = await position(page);
      pass('debounced scroll save');

      await page.reload();
      await opened(page, chapters[1]);
      assert.equal(await page.locator('#reader').getAttribute('data-theme'), 'sepia');
      assert.equal(await page.locator('#reader').evaluate((el) => el.style.getPropertyValue('--bk-text-size')), '23px');
      assert.deepEqual(await position(page), before);
      const top = await prose.evaluate((node) => node.scrollTop);
      assert.ok(Math.abs(top - expected.top) < 60, `restored scroll ${top}`);
      await checkParagraph(page, expected.block);
      await page.goto('about:blank');
      await page.goto(reader);
      await opened(page, chapters[1]);
      assert.deepEqual(await position(page), before);
      await checkParagraph(page, expected.block);
      pass('resume with and without hash');

      const contents = await moveToParagraph(page, 1, 'contents');
      await page.getByRole('dialog', { name: 'Contents' }).waitFor();
      assert.notEqual(contents.pending.blockId, contents.block);
      assert.equal(contents.flushed.blockId, contents.block);
      assert.equal(await page.getByRole('button', { name: /bookmark/i }).count(), 0);
      await page.getByRole('button', { name: 'Close contents' }).click();
      pass('Contents flush');

      const back = await moveToParagraph(page, 2, 'back');
      const resume = page.getByRole('link', { name: 'Continue · Chapter 2', exact: true });
      await resume.waitFor();
      assert.notEqual(back.pending.blockId, back.block);
      const saved = await position(page);
      assert.equal(saved.blockId, back.block);
      assert.equal(await page.getByRole('button', { name: /bookmark/i }).count(), 0);
      await page.reload();
      await resume.click();
      await opened(page, chapters[1]);
      assert.deepEqual(await position(page), saved);
      await checkParagraph(page, back.block);
      pass('Back flush and Continue to the same paragraph');

      for (const [index, event] of [[3, 'hidden'], [4, 'pagehide']]) {
        const target = await moveToParagraph(page, index, event);
        assert.notEqual(target.pending.blockId, target.block);
        assert.equal(target.flushed.blockId, target.block);
        await page.goto('about:blank');
        await page.goto(reader + '#book');
        await resume.click();
        await opened(page, chapters[1]);
        await checkParagraph(page, target.block);
        pass(event + ' flush and Continue');
      }

      const [left] = await Promise.all([
        moveToParagraph(page, 0, 'leave'),
        page.waitForURL('about:blank'),
      ]);
      assert.notEqual(left.pending.blockId, left.block);
      await page.goto(reader + '#book');
      await resume.click();
      await opened(page, chapters[1]);
      assert.equal((await position(page)).blockId, left.block);
      await checkParagraph(page, left.block);
      pass('page navigation flush and Continue');

      assert.equal(await page.evaluate(() => window.playback.contexts), 0);
      await page.getByRole('button', { name: 'Scene music', exact: true }).click();
      await page.waitForFunction(() => window.playback.decoded >= 1);
      const activeCue = await page.evaluate(() => {
        const scroller = document.querySelector('.bk-prose');
        const markers = [...scroller.querySelectorAll('[data-cue]')];
        const current = markers.findLast((marker) => marker.getBoundingClientRect().top <= scroller.clientHeight * .32)?.dataset.cue || 'calm';
        const next = markers.find((marker) => marker.dataset.cue !== current);
        scroller.scrollTop += next.getBoundingClientRect().top - scroller.clientHeight * .32 + 10;
        return current;
      });
      assert.ok(activeCue);
      await page.waitForFunction(() => window.playback.decoded >= 2);
      await page.getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('button', { name: 'dark', exact: true }).click();
      await page.getByRole('slider', { name: 'Text size' }).fill('26');
      assert.equal(await page.getByRole('switch', { name: 'Scene music' }).getAttribute('aria-checked'), 'true');
      await page.keyboard.press('Escape');
      await page.reload();
      await opened(page, chapters[1]);
      assert.equal(await page.evaluate(() => window.playback.contexts), 0);
      assert.equal(await page.getByRole('button', { name: 'Scene music', exact: true }).getAttribute('aria-pressed'), 'false');
      pass('audio tap, cue change and silent reload');

      await page.locator('.bk-reader-top').getByRole('link', { name: 'Back' }).click();
      assert.equal(await page.locator('.bk-byline').first().textContent(), 'Clandestine · 92 chapters');
      await page.getByRole('button', { name: 'Download', exact: true }).click();
      if (width === 1440) await page.getByRole('checkbox', { name: /Scene music/ }).check();
      await page.getByRole('button', { name: 'Save arc 1', exact: true }).click();
      await page.getByRole('button', { name: 'Close downloads' }).click();
      await page.getByRole('button', { name: 'Download', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Saved for offline reading.' }).waitFor({ timeout: 30000 });
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      const controlledScope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
      assert.equal(controlledScope, reader);
      await context.setOffline(true);
      await page.goto(reader + '#ch12');
      await opened(page, chapters[11]);
      await page.waitForFunction(() => document.querySelector('.bk-painting-image')?.naturalWidth > 0);
      const end = page.getByRole('navigation', { name: 'Chapter navigation' });
      await end.getByText('Not saved').waitFor();
      assert.equal(await end.getByRole('link', { name: /^Previous/ }).count(), 1);
      await page.reload();
      await opened(page, chapters[11]);
      if (width === 1440) {
        await page.getByRole('button', { name: 'Scene music', exact: true }).click();
        await page.waitForFunction(() => window.playback.decoded > 0);
      }
      await context.setOffline(false);
      pass(width === 1440 ? 'offline reload with music' : 'offline reload without music');

      await page.route('https://fonts.googleapis.com/css2?**', (route) => route.fulfill({
        contentType: 'text/css; charset=utf-8', body: '',
      }));
      await page.goto(origin + '/');
      await page.evaluate(() => document.fonts.ready);
      const card = page.locator('#project-drowned-heaven');
      await card.scrollIntoViewIfNeeded();
      await card.getByRole('heading', { name: manifest.title }).waitFor();
      assert.deepEqual(await card.locator('ul li').allTextContents(), ['TypeScript', 'Service worker', 'Web Audio', 'Python importer']);
      await page.waitForFunction(() => document.querySelector('#project-drowned-heaven img')?.naturalWidth > 0);
      const cardLink = card.getByRole('link', { name: 'Read chapter 1' });
      assert.equal(await cardLink.getAttribute('href'), '/drowned-heaven/#ch1');
      await cardLink.click();
      await opened(page, chapters[0]);
      pass('portfolio card');
      await context.close();
      console.log(width + ': functional checks passed');
    }

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ ...counts, consoleErrors: errors.length }, null, 2));
  } finally {
    if (errors.length) console.error(errors.join('\n'));
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  console.error(JSON.stringify(counts));
  process.exitCode = 1;
});
