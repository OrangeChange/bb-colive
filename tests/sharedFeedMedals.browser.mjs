import { chromium } from 'playwright';
import ts from 'typescript';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const source = await readFile('src/compat/sharedFeedMedals.ts', 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.setContent('<iframe></iframe>');
  await page.addScriptTag({ content: `var exports = {}; ${code}; window.medals = exports;` });
  const result = await page.evaluate(async () => {
    const doc = document.querySelector('iframe').contentDocument;
    const shell = doc.createElement('div'); doc.body.append(shell);
    const shadow = shell.attachShadow({ mode: 'open' });
    const host = doc.createElement('div'); shadow.append(host);
    host.innerHTML = '<span class="fans-medal">Laplace</span><yt-live-chat-author-medal-renderer>Blivechat</yt-live-chat-author-medal-renderer><span id="chat-medal">开放平台</span><span class="username">用户名</span><span class="gift-image-wrap">礼物</span>';
    const selected = [], bubbled = [];
    host.addEventListener('click', e => bubbled.push(e.target.className));
    const stop = medals.observeSharedFeedMedals(host, node => selected.push(node.textContent));
    const nodes = [...host.querySelectorAll('.fans-medal,yt-live-chat-author-medal-renderer,#chat-medal')];
    const semantics = nodes.map(node => [node.getAttribute('role'), node.tabIndex]);
    nodes[0].click();
    nodes[1].dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    const space = new doc.defaultView.KeyboardEvent('keydown', { key: ' ', bubbles: true, composed: true, cancelable: true });
    nodes[2].dispatchEvent(space);
    nodes[0].dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
    host.querySelector('.username').click(); host.querySelector('.gift-image-wrap').click();
    const later = doc.createElement('span'); later.className='fans-medal'; host.append(later);
    await new Promise(resolve => setTimeout(resolve));
    const laterRole = later.getAttribute('role');
    stop(); nodes[0].click();
    return { selected, semantics, laterRole, spacePrevented: space.defaultPrevented, bubbled };
  });
  assert.deepEqual(result.selected, ['Laplace', 'Blivechat', '开放平台']);
  assert.deepEqual(result.semantics, [['button',0],['button',0],['button',0]]);
  assert.equal(result.laterRole, 'button');
  assert.equal(result.spacePrevented, true);
  assert.deepEqual(result.bubbled, ['username', 'gift-image-wrap', 'fans-medal']);
  console.log('三套粉丝牌点击与键盘、跨 realm ShadowRoot、动态语义和动作隔离通过');
} finally { await browser.close(); }
