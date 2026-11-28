import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const builtEntry=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const stylesheet=builtEntry.match(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/)[1];
const css=await readFile(new URL('../dist'+stylesheet,import.meta.url),'utf8');
for(const entry of ['index.html','obs.html'])test(`${entry} 提前加载组件CSS仍保留原生底座优先级`,async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const page=await browser.newPage();
  const html=(await readFile(new URL('../'+entry,import.meta.url),'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');
  await page.setContent(html);
  await page.addStyleTag({content:css});
  await page.locator('#root').evaluate(root=>{root.innerHTML='<div class="event-area theme-surface live scene-live-list" style="--event-font-size:16px;--event-config-padding-scale:.5"><div class="event event-row type-chat"><span class="user-avatar avatar-wrap inline-flex"></span>原生弹幕</div></div>';});
  const actual=await page.locator('.event').evaluate(e=>{const s=getComputedStyle(e);return {top:s.paddingTop,right:s.paddingRight,bottom:s.paddingBottom,left:s.paddingLeft};});
  assert.deepEqual(actual,{top:'4px',right:'12px',bottom:'4px',left:'12px'},'应沿用1.4.0原生底座，不能被工具层的四边6px覆盖');
 }finally{await browser.close();}
});
