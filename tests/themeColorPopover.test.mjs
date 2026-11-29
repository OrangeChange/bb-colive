import test from 'node:test';
import assert from 'node:assert/strict';
import {placeThemeColorPopover} from '../src/components/themeColorPopover.ts';

test('色板下方有空间时紧贴触发器，下方不足时完整翻到上方', () => {
  assert.deepEqual(placeThemeColorPopover({left:120,top:128,bottom:160},{width:1000,height:760},{width:216,height:386}),{left:120,top:166});
  assert.deepEqual(placeThemeColorPopover({left:920,top:668,bottom:700},{width:1000,height:760},{width:216,height:386}),{left:778,top:276});
});

test('上下都不足时使用空间较大一侧并限高，不覆盖触发器', () => {
  assert.deepEqual(placeThemeColorPopover({left:100,top:300,bottom:332},{width:960,height:600},{width:216,height:430}),{left:100,top:6,maxHeight:288});
  assert.deepEqual(placeThemeColorPopover({left:100,top:200,bottom:232},{width:960,height:600},{width:216,height:430}),{left:100,top:238,maxHeight:356});
});

test('色板尺寸和窗口变化后仍保持边缘留白', () => {
  assert.deepEqual(placeThemeColorPopover({left:920,top:668,bottom:700},{width:1000,height:760}),{left:724,top:232});
  assert.deepEqual(placeThemeColorPopover({left:920,top:668,bottom:700},{width:1000,height:760},{width:292,height:390}),{left:702,top:272});
});
