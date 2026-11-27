import test from 'node:test';
import assert from 'node:assert/strict';
import { expandSharedFeedImports } from '../src/compat/laplace/sharedFeedTheme.ts';
test('远程导入保留层与媒体条件，资源地址以导入文件为基准', async () => {
  const css = await expandSharedFeedImports('@import "./theme.css" layer(custom) (min-width: 500px); .event{color:red}', async url => {
    assert.equal(url, 'https://example.com/styles/theme.css');
    return '.event{background:url(./image.png)}';
  }, 'https://example.com/styles/main.css');
  assert.match(css, /@layer custom/);
  assert.match(css, /@media \(min-width: 500px\)/);
  assert.match(css, /https:\/\/example.com\/styles\/image.png/);
  assert.doesNotMatch(css, /@import/);
});
test('同一导入只获取一次，字体导入仍交给文档字体加载', async () => {
  let loads = 0;
  const css = await expandSharedFeedImports('@import "a.css"; @import "a.css"; @import url("https://fonts.googleapis.com/css2?family=Jost");', async () => { loads++; return '.event{color:red}'; }, 'https://example.com/main.css');
  assert.equal(loads, 1);
  assert.match(css, /fonts.googleapis.com/);
  assert.equal((css.match(/color:red/g) || []).length, 2);
});
