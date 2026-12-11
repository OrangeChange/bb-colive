import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {compileNativeWidthQueries,nativeWidthState} from '../src/themes/nativeWidthQueries.ts';
test('公共底座保留窄宽度规则而不依赖尺寸查询容器',async()=>{const css=await readFile(new URL('../src/eventStyle.css',import.meta.url),'utf8');const result=compileNativeWidthQueries(css);assert(!result.includes('container-type: inline-size'));assert(result.includes('style(--native-small-20: 1)'));assert(result.includes('style(--native-small-6: 1)'));});
test('宽度状态按当前字体计算并保留小数',()=>{assert.deepEqual(nativeWidthState(95.5,16),{width:'95.5px',small20:'1',small6:'1'});assert.equal(nativeWidthState(320.01,16).small20,'0');});

test("非事件容器的尺寸查询保持原样",()=>{const css=".custom-panel{container-type:inline-size}@container panel (min-width:30em){.item{display:flex}}";assert.equal(compileNativeWidthQueries(css),css);});
