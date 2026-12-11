import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.connectOverCDP(process.env.APP_CDP || 'http://127.0.0.1:9903');
const page = browser.contexts()[0].pages().find(page => !page.url().includes('window='));
const toggle = page.locator('[aria-controls="right-workbench-content"]');
const native = command => page.evaluate(command => window.__TAURI_INTERNALS__.invoke(`plugin:window|${command}`, {label:'main'}), command);
const minimized = await native('is_minimized');
if(minimized){await native('unminimize');await page.waitForTimeout(700);}
await page.waitForFunction(() => document.querySelector('[aria-controls="right-workbench-content"]').getAttribute('aria-busy') !== 'true');
const original = await toggle.getAttribute('aria-expanded');
const session = await page.context().newCDPSession(page);
let counts = {};
session.on('Network.requestWillBeSent', ({request}) => {
  const url = new URL(request.url);
  if (url.hostname === 'ipc.localhost' && request.method === 'POST') {
    const name = decodeURIComponent(url.pathname.slice(1));
    counts[name] = (counts[name] || 0) + 1;
  }
});
await session.send('Network.enable');
const rounds=[];
try {
  for(let i=0;i<2;i++) {
    counts={};
    const before = await toggle.getAttribute('aria-expanded');
    await toggle.evaluate(button => button.click());
    await page.waitForFunction(() => document.querySelector('[aria-controls="right-workbench-content"]').getAttribute('aria-busy') !== 'true');
    await page.waitForTimeout(350);
    assert.notEqual(await toggle.getAttribute('aria-expanded'),before,'按钮应完成展开或收起');
    rounds.push({...counts});
  }
  console.log(JSON.stringify(rounds));
  for (const calls of rounds) assert.equal(calls['plugin:window|set_size'],1,'展开和收起各只调整一次原生窗口尺寸');
} finally {
  if(await toggle.getAttribute('aria-expanded')!==original){await toggle.evaluate(button=>button.click());await page.waitForTimeout(1000);}
  if(minimized) await native("minimize");
  await session.detach();await browser.close();
}
