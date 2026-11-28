import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto((process.env.MEDAL_TEST_URL || 'http://127.0.0.1:1474') + '/tests/fixtures/medalLifecycle.html', { waitUntil: 'commit', timeout: 60000 });
  const card = page.locator('.fan-medal-profile[data-state="open"]');
  const medals = mode => page.locator(`[data-mode="${mode}"]`).locator('.fan-medal,.fans-medal,yt-live-chat-author-medal-renderer').filter({ visible: true });
  const area = mode => page.locator(mode === 'native' ? '[data-mode="native"]' : `[data-mode="${mode}"] .event-area`);
  await medals('native').first().waitFor({ timeout: 180000 });
  for (const mode of ['native', 'laplace', 'blivechat-open']) {
    const targets = medals(mode);
    assert.equal(await targets.count(), 2, `${mode}真实组件应有两块粉丝牌`);
    await targets.first().click(); await card.waitFor();
    assert.equal(await card.getByRole('button', { name: '关闭', exact: true }).count(), 0, '资料浮层不增加关闭按钮');
    await targets.nth(1).click(); await page.waitForTimeout(250);
    assert.equal(await card.count(), 1, `${mode}窗口内只保留一个资料浮层`);
    await targets.nth(1).click(); await card.waitFor({ state: 'detached' });
    await targets.first().click(); await card.waitFor();
    await page.locator('#outside').click(); await card.waitFor({ state: 'detached' });
    assert.equal(await page.locator('#outside').evaluate(e => e === document.activeElement), true, '外部点击不抢回焦点');
    await targets.first().focus(); await targets.first().press('Enter'); await card.waitFor();
    await page.keyboard.press('Escape'); await card.waitFor({ state: 'detached' });
    assert.equal(await targets.first().evaluate(e => e === (e.getRootNode().activeElement ?? document.activeElement)), true);
    await targets.first().press('Space'); await card.waitFor();
    for (let i = 1; i <= 5; i++) {
      await area(mode).evaluate((e, step) => {
        const message = document.createElement('div'); message.textContent = '新增消息'; message.style.height = '2px'; e.append(message); e.scrollTop = step * 2;
      }, i);
      await page.waitForTimeout(120);
      assert.equal(await card.count(), 1, `${mode}新增消息自动跟随不关闭资料浮层`);
    }
    await area(mode).evaluate(e => e.style.width = '95%');
    await page.waitForTimeout(150);
    assert.equal(await card.count(), 1, '调整布局不关闭资料浮层');
    const bounds = await area(mode).boundingBox();
    await page.mouse.move(bounds.x + bounds.width - 20, bounds.y + 80);
    await page.mouse.wheel(0, 20);
    await card.waitFor({ state: 'detached' });
    await area(mode).evaluate(e => e.scrollTop = 0);
    await targets.first().click(); await card.waitFor();
    await page.locator('#page').evaluate(e => e.click()); await card.waitFor({ state: 'detached' });
    await page.locator('#page').click();
  }
  await medals('native').first().click(); await card.waitFor();
  await medals('laplace').first().click(); await page.waitForTimeout(200);
  assert.equal(await card.count(), 1, '原生与兼容入口共用同一个浮层');
  await page.keyboard.press('Escape'); await card.waitFor({ state: 'detached' });
  assert.equal(await medals('blivechat').count(), 0, 'BLC原版来源组件不显示粉丝牌');
  assert.deepEqual(errors, []);
  console.log('真实粉丝牌浮层：无关闭按钮，自动跟随和布局调整保持，用户滚动、外部点击、Esc、重复点击及页面退出正常');
} finally { await browser.close(); }
