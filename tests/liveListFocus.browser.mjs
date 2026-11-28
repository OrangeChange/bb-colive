import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  const css = await readFile(new URL('../src/App.css', import.meta.url), 'utf8');
  await page.setContent(`<style>${css}</style><div tabindex="0" class="event-area scene-live-list" style="height:100px;overflow:auto"><div style="height:1000px">现场事件</div><button>事件菜单</button></div>`);
  const area = page.locator('.event-area');
  const button = page.getByRole('button');
  await button.focus();
  const buttonOutline = await button.evaluate(e => getComputedStyle(e).outlineStyle);
  assert.notEqual(buttonOutline, 'none', '按钮保留键盘焦点轮廓');
  await area.focus();
  await area.press('End');
  assert.equal(await area.evaluate(e => getComputedStyle(e).outlineStyle), 'none', '现场列表容器聚焦后不显示外框');
  assert.ok(await area.evaluate(e => e.scrollTop > 0), 'End仍能滚动到列表底部');
  await area.press('Home');
  await page.waitForFunction(e => e.scrollTop === 0, await area.elementHandle());
  assert.equal(await area.evaluate(e => e.scrollTop), 0);
  await button.focus();
  assert.equal(await button.evaluate(e => getComputedStyle(e).outlineStyle), buttonOutline);
  console.log('现场容器无焦点框，键盘滚动与按钮焦点提示正常');
} finally { await browser.close(); }
