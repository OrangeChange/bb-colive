import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 15423 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const failures = [];
const run = async (name, action) => {
  try { await action(); console.log(`PASS ${name}`); }
  catch (error) { failures.push(error); console.error(`FAIL ${name}: ${error.message}`); }
};
try {
  await run('现场连续追加不重复读取容器内边距', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(7000);
    page.on('pageerror', error => console.error('Native fixture:', error.stack));
    await page.addInitScript(() => {
      const read = window.getComputedStyle;
      window.paddingReads = 0;
      window.getComputedStyle = function (node, ...args) {
        const style = read.call(this, node, ...args);
        if (!node.matches('.scene-live-list')) return style;
        return new Proxy(style, { get(target, property) {
          if (property === 'paddingTop') window.paddingReads++;
          const value = Reflect.get(target, property, target);
          return typeof value === 'function' ? value.bind(target) : value;
        } });
      };
    });
    await page.goto('http://127.0.0.1:15423/tests/fixtures/nativeEventIntegration.html', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.getByText('现场列表', { exact: true }).click();
    await page.locator('.scene-live-list').waitFor();
    await page.waitForTimeout(1000);
    await page.evaluate(() => { window.paddingReads = 0; });
    for (let i = 0; i < 20; i++) {
      await page.getByText('追加一条', { exact: true }).click();
      await page.waitForTimeout(35);
    }
    await page.waitForTimeout(300);
    const count = await page.evaluate(() => window.paddingReads);
    assert.ok(count <= 4, `20次追加读取paddingTop ${count}次`);
    await page.close();
  });
  await run('原生缩放列表挂载后行槽位连续且仍在底部', async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto('http://127.0.0.1:15423/tests/fixtures/nativeDomShell.html', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => window.setNativeShellCase != null);
    for (const scale of [0.7, 1, 1.5]) {
      await page.evaluate(scale => window.setNativeShellCase({
        mode: 'live', theme: 'default', id: 'scale' + scale, width: 460, alignment: 'top', scale, size: 16,
      }), scale);
      const list = page.locator(`[data-case="scale${scale}"] .scene-live-list`);
      await list.locator('[data-event-id]').first().waitFor();
      await page.waitForTimeout(950);
      const position = await list.evaluate(el => {
        const rows = [...el.querySelectorAll('.event-row-slot[data-index]')].map(node => node.getBoundingClientRect());
        return {
          count: rows.length,
          maxDelta: Math.max(...rows.slice(1).map((row, i) => Math.abs(row.top - rows[i].bottom))),
          gap: el.scrollHeight - el.scrollTop - el.clientHeight,
        };
      });
      assert.ok(position.count > 1 && position.maxDelta <= 1 && Math.abs(position.gap) <= 2, JSON.stringify({ scale, ...position }));
    }
    await page.close();
  });
  await run('跟随中透明度动画不反复测量列表', async () => {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:15423/tests/fixtures/localFeedReading.html');
    await page.locator('#a [data-event-id]').first().waitFor();
    await page.waitForTimeout(300);
    const count = await page.locator('#a').evaluate(async node => {
      const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight');
      let reads = 0;
      Object.defineProperty(node, 'scrollHeight', { configurable: true, get() { reads++; return descriptor.get.call(this); } });
      for (let i = 0; i < 20; i++) {
        node.lastElementChild.style.opacity = i % 2 ? '0.7' : '1';
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      delete node.scrollHeight;
      return reads;
    });
    assert.ok(count <= 2, `透明度变化读取scrollHeight ${count}次`);
    await page.close();
  });
  await run('缩放后行高变化保持历史锚点', async () => {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:15423/tests/fixtures/localFeedReading.html');
    const list = page.locator('#a');
    await list.locator('[data-event-id]').first().waitFor();
    await list.evaluate(node => { node.style.zoom = '0.7'; });
    await page.waitForTimeout(300);
    await list.hover(); await page.mouse.wheel(0, -300); await page.waitForTimeout(300);
    const read = () => list.evaluate(node => {
      const top = node.getBoundingClientRect().top;
      const row = [...node.children].find(row => row.getBoundingClientRect().bottom > top);
      return { id: row.dataset.eventId, offset: row.getBoundingClientRect().top - top };
    });
    const before = await read();
    await list.evaluate(node => { node.firstElementChild.style.paddingBlock = '20px'; });
    await page.waitForTimeout(300);
    const after = await read();
    assert.equal(after.id, before.id);
    assert.ok(Math.abs(after.offset - before.offset) <= 1, JSON.stringify({ before, after }));
    await page.close();
  });
  await run('行padding改变仍保持最新', async () => {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:15423/tests/fixtures/localFeedReading.html');
    await page.locator('#a [data-event-id]').first().waitFor();
    await page.waitForTimeout(300);
    await page.locator('#a').evaluate(node => { node.firstElementChild.style.paddingBlock = '20px'; });
    await page.waitForTimeout(250);
    assert.ok(await page.locator('#a').evaluate(node => Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop) <= 2));
    await page.close();
  });
  await run('行外边距改变仍保持最新', async () => {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:15423/tests/fixtures/localFeedReading.html');
    await page.locator('#a [data-event-id]').first().waitFor();
    await page.waitForTimeout(300);
    await page.locator('#a').evaluate(node => { node.lastElementChild.style.marginBottom = '80px'; });
    await page.waitForTimeout(250);
    assert.ok(await page.locator('#a').evaluate(node => Math.abs(node.scrollHeight - node.clientHeight - node.scrollTop) <= 2));
    await page.close();
  });
} finally { await browser.close(); await server.close(); }
if (failures.length) throw new AggregateError(failures, '滚动测量回归失败');
