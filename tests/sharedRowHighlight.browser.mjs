import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => console.error(error.message));
  await page.route('https://**/*', route => route.abort());
  await page.goto(`${process.env.HOST_CONTROLS_URL || 'http://127.0.0.1:1474'}/laplace-feed.html?mode=shared&theme=simple&count=150`, { waitUntil: 'commit', timeout: 60000 });
  const area = page.locator('[data-laplace-shared-feed] .event-area').first();
  await page.waitForTimeout(2500);
  await page.waitForFunction(() => [...document.querySelectorAll('[data-laplace-shared-feed]')].some(h => h.shadowRoot?.querySelector('.compatible-event-interaction-host')), null, { polling: 100, timeout: 60000 });
  await area.focus(); await area.press('End'); await page.waitForTimeout(400);
  const pick = async () => {
    const id = await area.evaluate(a => {
      const bounds = a.getBoundingClientRect();
      return [...a.querySelectorAll('.compatible-event-interaction-host')].find(row => {
        const r = row.getBoundingClientRect();
        return r.height > 20 && r.top >= bounds.top && r.bottom <= bounds.bottom;
      })?.dataset.eventId;
    });
    assert.ok(id, '应有完整可见的事件行');
    const row = area.locator(`.compatible-event-interaction-host[data-event-id="${id}"]`);
    const name = await row.locator('slot').getAttribute('name');
    return { row, controls: page.locator(`[data-compatible-host-controls="row"][slot="${name}"]`) };
  };
  const check = async (row, controls, active = true) => {
    await page.waitForTimeout(180);
    const paint = await controls.evaluate(e => {
      const s = getComputedStyle(e, '::before');
      return { content: s.content, opacity: Number(s.opacity), background: s.backgroundColor, pointerEvents: s.pointerEvents };
    });
    assert.notEqual(paint.content, 'none', '软件控件层应生成整行高光');
    assert.equal(paint.opacity, active ? 1 : 0);
    assert.equal(paint.pointerEvents, 'none');
    assert.notEqual(paint.background, 'rgba(0, 0, 0, 0)');
    const a = await row.boundingBox(), b = await controls.boundingBox();
    for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(a[key] - b[key]) < 1, `${key}应贴合事件行`);
  };
  let { row, controls } = await pick();
  await row.hover({ position: { x: 4, y: 4 } });
  await check(row, controls);
  await page.mouse.move(0, 0);
  await check(row, controls, false);
  const trigger = controls.getByRole('button', { name: '打开事件菜单', exact: true });
  await trigger.focus();
  await check(row, controls);
  await trigger.press('Enter');
  await page.getByRole('menu', { name: '事件菜单', exact: true }).waitFor();
  await check(row, controls);
  await page.keyboard.press('Escape');
  await area.focus(); await area.press('Home');
  await page.waitForTimeout(250);
  ({ row, controls } = await pick());
  await row.hover({ position: { x: 4, y: 4 } }); await check(row, controls);
  await page.setViewportSize({ width: 1000, height: 800 });
  const separator = page.getByRole('separator', { name: '调整左右区域宽度', exact: true });
  const box = await separator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.move(box.x - 100, box.y + box.height / 2, { steps: 6 }); await page.mouse.up();
  ({ row, controls } = await pick());
  await row.hover({ position: { x: 4, y: 4 } }); await check(row, controls);
  console.log('共享事件行高光：悬停、离开、键盘焦点、菜单展开、滚动和分区调整通过');
} finally { await browser.close(); }
