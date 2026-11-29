import { readUiSource } from "./helpers/readUiSource.mjs";
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

for (const file of ['src/eventStyle.css','src/archiveEventStyle.css','src/themes/nativeCardTheme.css','src/themes/nativeBubbleTheme.css']) {
  test(`${file}仅使用语义类和伪类选择器`,()=>{
    const selectors=[];
    postcss.parse(readUiSource(file,'utf8')).walkRules(rule=>{
      selectorParser(root => root.walkAttributes(attribute => {
        if (attribute.attribute !== 'aria-expanded' || attribute.operator !== '=' || !['true', 'false'].includes(attribute.value)) selectors.push(rule.selector);
      })).processSync(rule.selector);
    });
    assert.deepEqual(selectors,[]);
  });
}

test('应用基础样式的回看范围使用同一语义类',()=>{
  const css=readUiSource('src/App.css','utf8');
  assert.doesNotMatch(css,/\[data-event-surface=/);
  assert.match(css,/\.event\.event-surface-archive\.event-row-highlight/);
});

test('轻量气泡不依赖匿名HTML包装标签',()=>{
  postcss.parse(readUiSource('src/themes/nativeBubbleTheme.css','utf8')).walkRules(rule=>{
    assert.doesNotMatch(rule.selector,/(?:^|[\s>+~,(])(?:div|span|img|details|summary)(?=[\s>+~.#:\[),]|$)/);
  });
});
