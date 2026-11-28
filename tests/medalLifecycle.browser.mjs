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
  await medals('native').first().waitFor({ timeout: 60000 });
  for (const mode of ['native', 'laplace', 'blivechat-open']) {
    const targets = medals(mode);
    assert.equal(await targets.count(), 2, `${mode}真实组件应有两块粉丝牌`);
    await targets.first().click(); await card.waitFor();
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
    await card.getByRole('button', { name: '关闭', exact: true }).click(); await card.waitFor({ state: 'detached' });
    await targets.first().click(); await card.waitFor();
    await area(mode).evaluate(e => e.scrollTop = 10);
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
  console.log('真实原生、LAPLACE、BLC开放版组件的互斥、重复点击、外部点击、Esc、关闭按钮、滚动和页面退出通过；BLC原版无粉丝牌节点');
} finally { await browser.close(); }
