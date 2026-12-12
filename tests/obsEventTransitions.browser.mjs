import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.OBS_TRANSITIONS_TEST_URL || 'http://127.0.0.1:1437';

test('OBS 追加、更新和退场保持事件与动画状态', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    await page.route(`${base}/obs-transition-test`, route => route.fulfill({ contentType: 'text/html', body: '<div id="root"></div>' }));
    await page.goto(`${base}/obs-transition-test`);
    await page.evaluate(async () => { await import('/tests/fixtures/obsEventTransitions.mjs'); });
    await page.evaluate(() => window.__render([{ id: 'a', text: 'one' }]));
    await page.locator('span').first().waitFor();
    await page.evaluate(() => { window.__commits = []; window.__render([{ id: 'a', text: 'updated' }, { id: 'b', text: 'new' }]); });
    await page.getByText('a:updated').waitFor();
    assert.deepEqual(await page.evaluate(() => window.__commits), ['a,b']);
    await page.evaluate(() => window.__render([{ id: 'b', text: 'new' }], [], ['a']));
    await page.locator('[data-removing="true"]').waitFor();
    assert.equal(await page.locator('[data-removing="true"]').textContent(), 'a:updated');
    await page.locator('[data-removing="true"]').waitFor({ state: 'detached' });
    assert.deepEqual(await page.locator('span').allTextContents(), ['b:new']);
    await page.evaluate(() => window.__render([{ id: 'c', text: 'new' }], ['b']));
    await page.getByText('c:new').waitFor();
    assert.deepEqual(await page.locator('span').allTextContents(), ['c:new']);
    await page.evaluate(() => {
      window.offscreen.add('c');
      window.__commits = [];
      window.__render([{ id: 'd', text: 'latest' }], [], ['c']);
    });
    await page.getByText('d:latest').waitFor();
    assert.deepEqual(await page.evaluate(() => window.__commits), ['d']);
  } finally {
    await browser.close();
  }
});
