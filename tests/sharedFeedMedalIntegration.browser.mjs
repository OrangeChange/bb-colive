import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const bundle = await build({
  stdin: { resolveDir: process.cwd(), sourcefile: 'sharedFeedMedalIntegration.tsx', loader: 'tsx', contents: `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import { CompatibleEventRenderer } from './src/compat/CompatibleEventRenderer';
    const medal = { name: '测试牌', level: 10, anchorUid: '123', anchorName: '主播' };
    const event = { id: 'medal-integration', type: 'danmaku', timestamp: Date.now(), user: { uid: '456', name: '测试用户', medal }, text: '内容' };
    const render = () => <><span className="fans-medal">Laplace</span><yt-live-chat-author-medal-renderer>Blivechat</yt-live-chat-author-medal-renderer><span id="chat-medal">开放平台</span><span className="username">用户名</span><span className="gift-image-wrap">礼物</span></>;
    window.actions = [];
    window.root = createRoot(document.getElementById('root'));
    window.root.render(<CompatibleEventRenderer event={event} render={render} fallback={null} dispatch={(_id, action) => { window.actions.push(action); return true; }} />);
  ` },
  bundle: true, write: false, format: 'iife', jsx: 'automatic',
  plugins: [{ name: 'medal-profile-port', setup(builder) {
    builder.onLoad({ filter: /[/\\]FanMedalProfile\.tsx$/ }, () => ({ loader: 'tsx', contents: `
      import React from 'react';
      export function FanMedalProfile({ medal, anchor, getAnchorRect, onClose }) {
        return <div role="dialog" aria-label="粉丝牌详情" data-anchor-left={anchor.left}>
          <span>{medal.anchorName}</span><button onClick={onClose}>关闭</button>
        </div>;
      }
    ` }));
  } }],
});
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  await page.setContent('<div id="root"></div>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const medals = page.locator('.fans-medal,yt-live-chat-author-medal-renderer,#chat-medal');
  await medals.first().waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.fans-medal,yt-live-chat-author-medal-renderer,#chat-medal')].every(node => node.getAttribute('role') === 'button' && node.tabIndex === 0));
  for (const [index, action] of ['click', 'Enter', 'Space'].entries()) {
    const medal = medals.nth(index);
    if (action === 'click') await medal.click();
    else { await medal.focus(); await medal.press(action); }
    await page.getByRole('dialog', {name:'粉丝牌详情'}).waitFor();
    assert.equal(await page.getByRole('dialog').locator('span').textContent(), '主播');
    const position = await medal.boundingBox();
    assert.equal(Number(await page.getByRole('dialog').getAttribute('data-anchor-left')), position.x);
    await page.getByRole('button', {name:'关闭',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'detached'});
    assert.equal(await medal.evaluate(node => node === node.ownerDocument.activeElement), true);
  }
  await page.locator('.username').click();
  await page.locator('.gift-image-wrap').click();
  assert.deepEqual(await page.evaluate(() => window.actions), ['filter-user', 'gift-effect']);
  await medals.first().click();
  await page.getByRole('dialog').waitFor();
  await page.evaluate(() => window.root.unmount());
  await page.getByRole('dialog').waitFor({state:'detached'});
  console.log('真实React宿主：三套粉丝牌语义、详情点击/键盘、关闭焦点、坐标与卸载通过');
} finally { await browser.close(); }
