import assert from 'node:assert/strict';import {createServer} from 'vite';import {chromium} from 'playwright';
const server=await createServer({server:{host:'127.0.0.1',port:15415},logLevel:'error'});await server.listen();const browser=await chromium.launch({headless:true});const page=await browser.newPage();
try {
 await page.goto('http://127.0.0.1:15415/tests/fixtures/nativeLayoutRepair.html');
 const count=await page.evaluate(()=>{
  const conditions=new Set();const walk=parent=>{for(const r of parent.cssRules){if(r.constructor.name==='CSSContainerRule'&&r.conditionText.startsWith('app-window '))conditions.add(r.conditionText.slice(11));if(r.cssRules)walk(r);}};for(const sheet of document.styleSheets){try{walk(sheet);}catch{}}
  if(!conditions.size)throw Error('构建后的宽度断点缺少根容器规则');for(const condition of ['(max-width: 380px)','(max-width: 440px)','(max-width: 520px)','(max-width: 600px)','(max-width: 620px)','(max-width: 780px)','(min-width: 1500px)'])conditions.add(condition);window.widthConditions=[...conditions];const style=document.createElement('style');style.textContent=window.widthConditions.map((condition,i)=>`@container app-window ${condition}{.width-sentinel-${i}{--matched:1}}`).join('');document.head.appendChild(style);for(let i=0;i<window.widthConditions.length;i++){const e=document.createElement('div');e.className='width-sentinel-'+i;e.style.cssText='position:fixed;width:0;height:0';document.body.appendChild(e);}const fixed=document.createElement('div');fixed.id='width-fixed';fixed.style.cssText='position:fixed;right:11px;bottom:13px;width:20px;height:20px';document.body.appendChild(fixed);return conditions.size;
 });
 assert(count>0,'构建后的宽度断点应使用根容器');
 for(const width of [480,600,639,640,641,759,760,761,767,768,769,960,1023,1024,1279,1280,1500]) {
  await page.setViewportSize({width,height:800});
  const result=await page.evaluate(()=>({conditions:window.widthConditions.map((c,i)=>({condition:c,expected:matchMedia(c).matches,actual:getComputedStyle(document.querySelector('.width-sentinel-'+i)).getPropertyValue('--matched')==='1'})),fixed:document.querySelector('#width-fixed').getBoundingClientRect().toJSON(),body:document.body.getBoundingClientRect().width}));
  assert(result.conditions.every(x=>x.actual===x.expected),JSON.stringify({width,result}));assert(Math.abs(result.fixed.x-(width-31))<1);assert(Math.abs(result.fixed.y-767)<1);assert.equal(result.body,width);
 }
 console.log(JSON.stringify({conditions:count,viewports:17,responsiveEquivalent:true,fixedPosition:true}));
}finally{await browser.close();await server.close();}
