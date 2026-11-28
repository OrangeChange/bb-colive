import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const entry = `import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {WorkbenchScroll} from './src/components/WorkbenchSurface';

function App(){const [long,setLong]=useState(false);window.switchContent=()=>flushSync(()=>setLong(v=>!v));return <main style={{position:'relative',display:'flex',flexDirection:'column',height:'calc(100vh - 40px)',width:400}}><WorkbenchScroll tabIndex={0} aria-label="正文"><div id="content" style={{height:long?1800:80,flexShrink:0}}><img id="late-image"/></div></WorkbenchScroll></main>}
window.syncReads=[];window.recordReads=false;
for(const key of ['clientHeight','scrollHeight']){const descriptor=Object.getOwnPropertyDescriptor(Element.prototype,key);Object.defineProperty(Element.prototype,key,{...descriptor,get(){if(window.recordReads&&(this.classList.contains('settings-panel-scroll')||this.classList.contains('settings-panel-scrollbar')))window.syncReads.push(key);return descriptor.get.call(this)}})}
window.recordReads=true;flushSync(()=>createRoot(document.getElementById('root')).render(<App/>));window.recordReads=false;window.initialReads=[...window.syncReads];window.syncReads=[];`;
const bundle=await build({stdin:{contents:entry,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'esm',jsx:'automatic'});
const server=createServer((req,res)=>{
  if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);return;}
  res.setHeader('Content-Type','text/html');
  res.end('<html><head><style>.settings-panel-scroll{min-height:0;flex:1;overflow-y:auto;padding:0 16px 56px;scrollbar-width:none}.settings-panel-scrollbar{position:absolute;right:0;top:44px;bottom:56px;width:10px;pointer-events:none}.settings-panel-scrollbar-thumb{width:6px;min-height:24px;pointer-events:auto;touch-action:none}</style></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>');
});
let browser;
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser = await chromium.launch({headless:true,args:['--no-proxy-server']});
  const page = await browser.newPage({viewport:{width:600,height:600}});
  page.setDefaultTimeout(15000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/workbench-scroll.html`);
  await page.getByLabel('正文').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.initialReads),[],'初次挂载不能同步读取滚动层或轨道尺寸');
  await page.waitForFunction(()=>parseFloat(document.querySelector('.settings-panel-scrollbar-thumb').style.height)>0);
  const reads=await page.evaluate(()=>{window.recordReads=true;window.switchContent();window.recordReads=false;return window.syncReads;});
  assert.deepEqual(reads,[],'切换内容的同步提交不能读取滚动层或轨道尺寸');
  const geometry=()=>page.evaluate(()=>{const s=document.querySelector('.settings-panel-scroll'),t=document.querySelector('.settings-panel-scrollbar'),thumb=t.firstElementChild;return {viewport:s.clientHeight,content:s.scrollHeight,track:t.clientHeight,height:parseFloat(thumb.style.height),offset:new DOMMatrix(getComputedStyle(thumb).transform).m42,top:s.scrollTop};});
  const settled=()=>page.waitForFunction(()=>{const s=document.querySelector('.settings-panel-scroll'),t=document.querySelector('.settings-panel-scrollbar'),thumb=t.firstElementChild;return Math.abs(parseFloat(thumb.style.height)-Math.min(t.clientHeight,Math.max(24,t.clientHeight*s.clientHeight/s.scrollHeight)))<1;});
  await settled();const long=await geometry();assert.ok(long.height<long.track);
  await page.evaluate(()=>{document.querySelector('#content').style.height='2600px';});
  await settled();assert.ok((await geometry()).height<long.height,'后代尺寸变化更新滑块');
  await page.evaluate(()=>{const c=document.querySelector('#content');c.style.height='auto';c.firstElementChild.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="3200"/>');});
  await page.locator('#late-image').evaluate(img=>img.decode());await settled();
  assert.ok((await geometry()).content>=3200,'异步图片扩展滚动范围');
  await page.setViewportSize({width:600,height:800});await settled();
  assert.ok((await geometry()).viewport>long.viewport,'窗口高度变化更新滚动范围');
  const thumb=page.locator('.settings-panel-scrollbar-thumb');const box=await thumb.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2,box.y+box.height/2+100);await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('.settings-panel-scroll').scrollTop>100);
  assert.ok((await geometry()).offset>0,'拖动同步滑块位置');
  await page.getByLabel('正文').focus();await page.keyboard.press('Home');await page.waitForFunction(()=>document.querySelector('.settings-panel-scroll').scrollTop===0);
  await page.keyboard.press('PageDown');await page.waitForFunction(()=>document.querySelector('.settings-panel-scroll').scrollTop>100);
  await page.evaluate(()=>{document.querySelector('#late-image').removeAttribute('src');window.switchContent();});
  await settled();const short=await geometry();assert.equal(short.height,short.track,'内容收缩后滑块占满轨道');assert.equal(short.offset,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: 同步切换无尺寸读取；内容、异步图片、窗口尺寸、拖动和键盘滚动正常');
} finally {await browser?.close();await server.close();}
