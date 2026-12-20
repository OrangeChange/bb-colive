import assert from 'node:assert/strict';
import manifest from '../package.json' with { type: 'json' };
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { mkdir, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const versions = (await readdir('docs/releases')).filter(name => /^\d+\.\d+\.\d+\.md$/.test(name));
const server = await createServer({ server: { host: '127.0.0.1', port: 15402 }, optimizeDeps: { entries: ['tests/fixtures/releaseHistory.html'], include: ['react', 'react-dom/client'] }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1040, height: 850 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.historyOffline = true;
    window.__TAURI_INTERNALS__ = { invoke: async command => {
      if (command !== 'list_software_releases') throw Error(`Unexpected command ${command}`);
      if (window.historyOffline) throw Error('offline');
      return [{version:'1.4.0', publishedAt:'2026-11-26T13:56:12Z', notes:'旧版仅有中文说明'}];
    } };
  });
  await page.goto('http://127.0.0.1:15402/tests/fixtures/releaseHistory.html');
  await page.evaluate(async () => (await import('/src/updates/store.ts')).useSoftwareUpdate.setState({phase:'downloading',received:123,total:456}));
  const label = key => page.evaluate(async key => (await import('/src/i18n/index.ts')).uiText(key), key);
  for (const language of ['zh-CN', 'zh-Hant', 'en', 'ja']) {
    await page.evaluate(async language => (await import('/src/i18n/index.ts')).setUiLanguage(language), language);
    const trigger = page.getByRole('button', { name: await label('updates.history'), exact: true });
    assert.equal(await trigger.locator('xpath=..').getAttribute('class'), 'software-update-version');
    assert.equal(await trigger.locator('xpath=ancestor::button').count(), 0);
    for (const width of [720, 320, 240]) {
      await page.locator('.software-update-settings').evaluate((element, width) => { element.style.width = `${width}px`; }, width);
      const row = page.locator('.software-update-version');
      const version = await row.locator('span').boundingBox();
      const button = await trigger.boundingBox();
      const bounds = await row.boundingBox();
      assert.ok(button.x >= bounds.x && button.x + button.width <= bounds.x + bounds.width + 1, `${language}/${width}: history fits`);
      assert.ok(version.x >= bounds.x && version.x + version.width <= bounds.x + bounds.width + 1, `${language}/${width}: version fits`);
      if (width === 720) assert.ok(Math.abs(version.y + version.height / 2 - button.y - button.height / 2) <= 1, `${language}: same row, vertically centered`);
      assert.equal(await row.evaluate(element => element.scrollWidth <= element.clientWidth), true);
    }
    await page.locator('.software-update-settings').evaluate(element => { element.style.width = ''; });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await dialog.getByText(await label('updates.historyOffline')).waitFor();
    assert.equal(await dialog.locator('.software-update-notes').getAttribute('lang'), language);
    assert.equal(await dialog.locator('.release-history-version').count(), versions.length);
    assert.equal(await dialog.locator('.release-history-version').first().innerText(), manifest.version);
    await dialog.getByRole('button', { name: /1\.5\.0/ }).click();
    assert.ok((await dialog.locator('.software-update-notes').innerText()).length > 100);
    await page.keyboard.press('Escape');
    assert.equal(await trigger.evaluate(element => document.activeElement === element), true);
    assert.deepEqual(await page.evaluate(async () => {
      const {phase,received,total} = (await import('/src/updates/store.ts')).useSoftwareUpdate.getState();
      return {phase,received,total};
    }), {phase:'downloading',received:123,total:456});
  }
  await page.getByRole('button', { name: await label('updates.history'), exact: true }).click();
  await page.evaluate(() => { window.historyOffline = false; });
  await page.getByRole('dialog').getByRole('button', {name: await label('updates.historyRetry')}).click();
  await page.getByRole('dialog').getByRole('button', {name:/1\.4\.0/}).click();
  assert.equal(await page.locator('.release-history-notes .software-update-notes').getAttribute('lang'), 'zh-CN');
  assert.equal(await page.locator('.release-history-notes .software-update-notes').innerText(), '旧版仅有中文说明');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.evaluate(async () => (await import('/src/i18n/index.ts')).setUiLanguage('ja'));
  await page.evaluate(() => { window.historyOffline = true; });
  await page.getByRole('button', { name: await label('updates.history'), exact: true }).click();
  await page.getByRole('dialog').getByText(await label('updates.historyOffline')).waitFor();
  assert.equal(await page.locator('.release-history-version').count(), versions.length + 1);
  const evidence = join(tmpdir(), 'bb-colive-release-history');
  await mkdir(evidence, {recursive:true});
  await page.screenshot({path:join(evidence,'wide-ja.png'), animations:'disabled'});
  await page.setViewportSize({width:480,height:700});
  await page.getByRole('dialog').getByRole('combobox').click();
  await page.getByRole('option', {name:/1\.6\.0/}).click();
  const bounds = await page.getByRole('dialog').boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 480);
  assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 700);
  assert.equal(await page.getByRole('dialog').evaluate(element => element.scrollWidth <= element.clientWidth), true);
  await page.screenshot({path:join(evidence,'narrow-ja.png'), animations:'disabled'});
  const notesViewport = page.locator('.release-history-notes [data-slot="scroll-area-viewport"]');
  await notesViewport.hover();
  await page.mouse.wheel(0, 600);
  await page.waitForFunction(() => document.querySelector('.release-history-notes [data-slot="scroll-area-viewport"]').scrollTop > 0);
  assert.deepEqual(errors, []);
  console.log(`四语入口、随包历史、离线提示、重试、重载后缓存、窄窗口选择、焦点返回、下载状态保持通过；截图：${evidence}`);
} finally { await browser.close(); await server.close(); }
