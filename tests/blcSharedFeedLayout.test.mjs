import test from 'node:test';
import assert from 'node:assert/strict';
import { measureBlcSharedRow } from '../src/compat/blivechat/sharedFeedLayout.ts';

test('BLC 卡片间的相邻外边距折叠，末行保留完整底部外边距', () => {
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = element => element.style;
  const card = {style:{marginTop:'20px',marginBottom:'40px'}};
  const next = {querySelector:()=>card};
  const row = {closest:()=>({getAttribute:()=>'1'}),getBoundingClientRect:()=>({height:160}),querySelector:selector=>selector.includes('blc-source-slot')?card:{style:{zoom:'1'}},getAttribute:name=>name==='data-index'?'0':'2',nextElementSibling:next};
  try {
    assert.equal(measureBlcSharedRow(row),140);
    assert.equal(measureBlcSharedRow({...row,getAttribute:name=>name==='data-index'?'1':'2'}),160);
    assert.equal(measureBlcSharedRow({...row,nextElementSibling:{querySelector:()=>null,style:{marginTop:'0px'}}}),160);
  } finally {globalThis.getComputedStyle=original;}
});
