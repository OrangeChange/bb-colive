import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { routeThemeRemoteUrls } from '../src/themes/themeRemoteCss.ts';

test('基础气泡字体通过既有缓存入口加载，不改写主题原文或字体描述', () => {
  const css = readFileSync('src-tauri/style-distribution/blc-open/基础气泡/base.css', 'utf8');
  const document = { themeId: 'blivechat-open-bubble', mode: 'blivechat-open', origin: 'builtin', metadata: { name: '基础气泡', sourceUrl: 'https://i1.xuehusang.cn/openlivechat-css/openlivechat.css' }, settings: {}, styles: { baseCss: css, visualCss: '', customCss: '' }, assets: [], revision: 1 };
  const origin = 'http://127.0.0.1:17920';
  const resolved = routeThemeRemoteUrls(document, origin);
  const remote = 'https://i1.xuehusang.cn/font/MiSans-Semibold.ttf';
  assert(resolved.styles.baseCss.includes(`${origin}/theme-remote?url=${encodeURIComponent(remote)}`));
  assert.equal(document.styles.baseCss, css);
  assert.deepEqual(resolved.assets, []);
  assert.deepEqual(resolved.settings, document.settings);
  assert.equal(routeThemeRemoteUrls(resolved, origin).styles.baseCss, resolved.styles.baseCss);
  assert(resolved.styles.baseCss.includes("font-family: 'allfonts'"));
});
