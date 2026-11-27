import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedFeedCss, compileSharedFeedCss, sharedFeedPositionTokens } from '../src/compat/laplace/sharedFeedCss.ts';

test('文档根与分区尺寸不会作用到宿主窗口', () => {
  const css = sharedFeedCss(':root { --event-font-size:20px } body { margin:0 } .scroll-area { height:100dvh; max-width:50vw; gap:.25rem }');
  assert.match(css, /:host/);
  assert.doesNotMatch(css, /(?:^|[},])\s*body\s*\{/);
  assert.match(css, /var\(--laplace-vh\)/);
  assert.match(css, /var\(--laplace-vw\)/);
  assert.match(css, /var\(--laplace-rem\)/);
});

test('事件直接子级选择器适配公共虚拟列表槽位，导入与动画定义保留', () => {
  const css = sharedFeedCss('@import url("font.css"); .event-list > .event { animation:enter 1s } @keyframes enter { from { opacity:0 } to { opacity:1 } }');
  assert.match(css, /\.event-row-slot/);
  assert.match(css, /@import url\("font.css"\)/);
  assert.match(css, /@keyframes enter/);
});

test('根选择器转换不改写属性内容和类名', () => {
  const css = sharedFeedCss('[data-label="body"] .body-text, html body .event { color:red }');
  assert.match(css, /\[data-label="body"\] \.body-text/);
  assert.match(css, /:host \.laplace-body \.event/);
});

test('事件位置规则不依赖虚拟槽位的 DOM 子级序号', () => {
  const css = sharedFeedCss('.can-motion .event:nth-last-child(-n+2){animation:enter 1s}.event--message{.can-motion &:nth-last-child(-n+2){animation:pop 1s}} .event .meta:nth-child(2){color:red}');
  assert.match(css, /\.event\[data-laplace-position/);
  assert.match(css, /&\[data-laplace-position/);
  assert.match(css, /\.meta:nth-child\(2\)/);
});

test('相邻事件选择器穿过公共行槽位，仍选择源事件', () => {
  const css = sharedFeedCss('.event--message + .event--gift .username{color:red}');
  assert.match(css, /:has\(/);
  assert.match(css, /event-row-slot/);
});

test('反向和虚拟窗口中的最后两条以完整列表位置判断', () => {
  const { positions } = compileSharedFeedCss('.event:nth-last-child(-n+2){color:red}');
  assert.equal(sharedFeedPositionTokens(positions, 97, 100), undefined);
  assert.equal(sharedFeedPositionTokens(positions, 98, 100), 'p0');
  assert.equal(sharedFeedPositionTokens(positions, 99, 100), 'p0');
});

test('字体和导入只提取一次，区域样式不重复保留内嵌字体', () => {
  const compiled = compileSharedFeedCss('@import url("font.css");@font-face{font-family:test;src:url(data:font/woff2;base64,AAAA)} .event{font-family:test}', { extractDocumentFonts: true });
  assert.match(compiled.fontCss, /@font-face/);
  assert.equal(compiled.imports.length, 1);
  assert.doesNotMatch(compiled.css, /@font-face|@import|AAAA/);
  assert.match(compiled.css, /font-family:test/);
});
test('文档主题属性在 Shadow 宿主上同样参与变量级联', () => {
  const css = sharedFeedCss('[data-theme="light"]{--mix-factor:98%}:root[data-theme="dark"] .event{color:white}');
  assert.match(css, /:host\(\[data-theme="light"\]\)/);
  assert.match(css, /:host\(\[data-theme="dark"\]\) \.event/);
});
test('主题的类型化动画变量在文档中注册', () => {
  const compiled = compileSharedFeedCss('@property --angle{syntax:"<angle>";inherits:false;initial-value:0deg}.event{--angle:20deg}', { extractDocumentFonts: true });
  assert.match(compiled.fontCss, /@property --angle/);
  assert.doesNotMatch(compiled.css, /@property/);
  assert.match(compiled.css, /--angle:20deg/);
});
