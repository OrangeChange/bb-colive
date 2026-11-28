import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
for (const mode of ['laplace', 'blivechat', 'blivechat-open']) test(`${mode} 空格操作按钮不会暂停列表跟随`, async () => {
 const bundle=await build({entryPoints:['src/compat/sharedFeedFollowing.ts'],bundle:true,write:false,format:'iife',globalName:'following',platform:'browser'});
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const page=await browser.newPage();
  await page.setContent('<div id="viewport" tabindex="0" style="height:100px;overflow:auto"><div style="height:500px"><button>标记事件</button><input aria-label="输入" /></div></div>');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(mode=>{window.pauses=0;window.clicks=0;const node=document.getElementById('viewport');window.controller=following.attachSharedFeedFollowing(node,{mode,direction:'bottom',following:()=>true,onUserScroll:()=>pauses++});node.querySelector('button').onclick=()=>clicks++;},mode);
  await page.getByRole('button').focus();await page.keyboard.press('Space');
  assert.equal(await page.evaluate(()=>clicks),1);
  assert.equal(await page.evaluate(()=>pauses),0,'操作按钮不能改变跟随状态');
  await page.getByRole('textbox').focus();await page.keyboard.press('ArrowLeft');await page.keyboard.press('Space');
  assert.equal(await page.evaluate(()=>pauses),0,'输入控件不能被识别为列表滚动');
  await page.locator('#viewport').focus();await page.keyboard.press('PageUp');
  assert.equal(await page.evaluate(()=>pauses),1,'列表自身的阅读快捷键仍须暂停跟随');
  await page.evaluate(()=>controller.dispose());
 } finally {await browser.close();}
});
for(const mode of ['laplace','blivechat','blivechat-open']) test(`${mode} 追加运动与阅读中断`,async()=>{
 const bundle=await build({entryPoints:['src/compat/sharedFeedFollowing.ts'],bundle:true,write:false,format:'iife',globalName:'following',platform:'browser'});
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{const page=await browser.newPage();await page.setContent('<div id="viewport" style="width:300px;height:200px;overflow:auto"><div id="content" style="height:1000px"></div></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.evaluate(mode=>{window.allowed=true;window.calls=[];const el=document.getElementById('viewport');el.scrollTop=800;const scroll=el.scrollTo.bind(el);el.scrollTo=x=>{calls.push(x);return scroll(x)};window.controller=following.attachSharedFeedFollowing(el,{mode,direction:'bottom',following:()=>allowed,onUserScroll:()=>{allowed=false},onLatest:()=>{allowed=true}});controller.append(['initial']);document.getElementById('content').style.height='1060px';controller.append(['initial','new']);},mode);
 await page.waitForTimeout(25);const midway=await page.$eval('#viewport',e=>e.scrollTop);assert(midway>=800&&midway<860,'追加应经过中间位置，不能直接跳到新底部');
 await page.waitForFunction(()=>Math.abs(document.getElementById('viewport').scrollTop-860)<1);
 if(mode==='laplace')assert.equal(await page.evaluate(()=>calls[0].behavior),'smooth');
 await page.evaluate(()=>{document.getElementById('content').style.height='1120px';controller.append(['initial','new','next']);document.getElementById('viewport').dispatchEvent(new WheelEvent('wheel',{deltaY:-100}));});
 assert.equal(await page.evaluate(()=>allowed),false);await page.waitForTimeout(100);const stopped=await page.$eval('#viewport',e=>e.scrollTop);await page.evaluate(()=>{document.getElementById('content').style.height='1180px';controller.append(['new','next','paused']);});await page.waitForTimeout(100);assert.equal(await page.$eval('#viewport',e=>e.scrollTop),stopped);
 await page.evaluate(()=>{window.allowed=false;document.getElementById('viewport').dispatchEvent(new KeyboardEvent('keydown',{key:'End',cancelable:true}));});assert.equal(await page.evaluate(()=>allowed),true,'End 到达最新边缘后必须恢复跟随');
 await page.evaluate(()=>controller.dispose());
 }finally{await browser.close();}
});
