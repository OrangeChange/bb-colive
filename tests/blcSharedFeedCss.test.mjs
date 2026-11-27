import test from 'node:test';
import assert from 'node:assert/strict';
import { compileBlcSharedFeedCss } from '../src/compat/blivechat/sharedFeedCss.ts';

test('来源滚动容器隐藏时不预留滚动条宽度，内部溢出规则不改变列表占宽', () => {
  const theme=compileBlcSharedFeedCss('#item-scroller{overflow-y:scroll}yt-live-chat-item-list-renderer #item-scroller{overflow:hidden}#item-scroller #items{overflow:visible}@layer config{#item-scroller{scrollbar-width:thin}}');
  assert.match(theme.css, /#item-scroller\s*\{[^}]*--blc-source-scrollbar-width:\s*var\(--blc-source-bar-width,\s*thin\)/);
  assert.match(theme.css, /--blc-source-bar-width:\s*thin/);
  assert.match(theme.css, /yt-live-chat-item-list-renderer #item-scroller\s*\{[^}]*--blc-source-scrollbar-width:\s*none/);
  assert.doesNotMatch(theme.css, /#item-scroller #items\s*\{[^}]*--blc-source-scrollbar-width/);
});

test('BLC 文档根和区域单位保持在分区内，字体单独注册', () => {
  const theme = compileBlcSharedFeedCss('@font-face{font-family:demo;src:url(/a.woff2)}html,body{margin:0}body[data-bb-host-managed="true"] #items{height:100vh;padding:1rem}@media(min-width:600px){#items{width:50vw}}');
  assert.match(theme.css, /:host/);
  assert.match(theme.css, /\.blc-body\[data-bb-host-managed/);
  assert.match(theme.css, /var\(--blc-vh\)/);
  assert.match(theme.css, /@container blc-viewport/);
  assert.doesNotMatch(theme.css, /@font-face/);
  assert.match(theme.fontCss, /@font-face/);
});

test('列表根的通配事件位置规则使用完整逻辑位置', () => {
  const theme = compileBlcSharedFeedCss('#items > *:nth-child(2n){opacity:.5}');
  assert.equal(theme.positions.length, 1);
  assert.match(theme.css, /data-blc-position/);
});

test('BLC 直接子级和位置选择器穿过虚拟行而不改变内部元素序号', () => {
  const theme = compileBlcSharedFeedCss('#items > yt-live-chat-text-message-renderer:last-child #message{color:red}#content span:nth-child(2){color:blue}');
  assert.match(theme.css, /event-row-slot/);
  assert.match(theme.css, /data-blc-position/);
  assert.match(theme.css, /span:nth-child\(2\)/);
  assert.equal(theme.positions.length, 1);
});
