import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';

test('主题库复用持久缩略图，修订、文件变化、尺寸和草稿不会命中旧画面',async()=>{
 const out=await build({stdin:{contents:`import React,{useState,useEffect}from'react';import{createRoot}from'react-dom/client';import{CachedThemeThumbnail}from'./src/components/CachedThemeThumbnail';
 window.mounts=0;function Preview({ready}){useEffect(()=>{window.mounts++;window.previewReady=ready;if(!window.deferReady)ready()},[ready]);return <div className="theme-library-thumbnail is-rendered" style={{height:112,background:'white',font:'bold 18px serif',boxShadow:'inset 0 0 12px #aaa'}}>字体阴影测试<img hidden loading="lazy" src="/missing-avatar.png"/></div>}
 function App(){const[shown,S]=useState(true),[revision,R]=useState(1),[draft,D]=useState(false),[width,W]=useState(364.8);window.show=S;window.revise=R;window.draft=D;window.width=W;return <div className="theme-workspace-home" style={{width,height:500,overflow:'auto'}}>{shown&&<CachedThemeThumbnail themeId="sample" revision={revision} preferences={{}} disabled={draft}>{ready=><Preview ready={ready}/>}</CachedThemeThumbnail>}</div>};createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
 const css=await readFile('src/components/themeWorkspace.css','utf8');
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':req.url==='/style.css'?'text/css':'text/html');res.end(req.url==='/app.js'?out.outputFiles[0].text:req.url==='/style.css'?css:'<style>*{box-sizing:border-box}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script src="/app.js"></script>')});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{const page=await browser.newPage({viewport:{width:800,height:600},deviceScaleFactor:1.25});const cdp=await page.context().newCDPSession(page);let stamp='one',fail=false;
 await page.exposeFunction('nativeInvoke',async(command,args)=>{if(command==='theme_thumbnail_source_version')return stamp;if(command==='theme_thumbnail_source_versions')return Object.fromEntries(args.themeIds.map(id=>[id,stamp]));if(command==='capture_theme_thumbnail_viewport'){if(fail)throw Error('capture failed');return(await cdp.send('Page.captureScreenshot',{format:'png'})).data}throw Error(command)});
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={invoke:(command,args)=>window.nativeInvoke(command,args)};addEventListener('DOMContentLoaded',()=>{const menu=document.createElement('div');menu.setAttribute('role','menu');menu.style.cssText='position:fixed;left:8px;top:8px;width:200px;height:80px;background:red;z-index:100';document.body.append(menu)})});
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.locator('.is-rendered').waitFor();await page.waitForTimeout(450);assert.equal(await page.locator('img[data-theme-thumbnail-cache]').count(),0,'菜单遮挡时不能保存画面');await page.evaluate(()=>{document.querySelector('[role="menu"]').remove();document.dispatchEvent(new Event('pointerup'))});
 await page.locator('img[data-theme-thumbnail-cache]').waitFor();assert.equal(await page.evaluate(()=>window.mounts),1);assert.equal(await page.locator('.is-rendered:not(.is-cached)').count(),0);
 const dimensions=await page.locator('img[data-theme-thumbnail-cache]').evaluate(i=>{const r=i.getBoundingClientRect();return{x:i.naturalWidth/r.width,y:i.naturalHeight/r.height}});assert.ok(Math.abs(dimensions.x-dimensions.y)<0.01,'缓存画面的横纵缩放比例应一致');
 await page.evaluate(()=>window.width(364.82));await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>window.mounts),1,'实际像素宽度相同的布局精度差异不应使缓存失效');await page.evaluate(()=>window.width(364.8));
 await page.evaluate(()=>window.show(false));await page.locator('img').waitFor({state:'detached'});await page.evaluate(()=>window.show(true));await page.locator('img[data-theme-thumbnail-cache]').waitFor();assert.equal(await page.evaluate(()=>window.mounts),1);
 await page.reload();await page.locator('img[data-theme-thumbnail-cache]').waitFor();assert.equal(await page.evaluate(()=>window.mounts),0);await page.evaluate(()=>document.querySelector('[role="menu"]').remove());
 await page.evaluate(()=>window.revise(2));await page.waitForFunction(()=>window.mounts===1);await page.locator('img[data-theme-thumbnail-cache]').waitFor();
 await page.evaluate(async()=>{for(const width of[370,380,390,400]){document.querySelector('.theme-workspace-home').style.width=width+'px';dispatchEvent(new Event('resize'));await new Promise(r=>setTimeout(r,20))}window.width(420)});await page.waitForTimeout(600);assert.equal(await page.evaluate(()=>window.mounts),2,'连续调整宽度结束后只生成一次');await page.locator('img[data-theme-thumbnail-cache]').waitFor();
 stamp='two';await page.evaluate(()=>{window.deferReady=true;window.show(false)});await page.locator('img').waitFor({state:'detached'});await page.evaluate(()=>window.show(true));await page.waitForFunction(()=>window.mounts===3);await page.evaluate(()=>{document.querySelector('.theme-workspace-home').dispatchEvent(new Event('scroll'));window.previewReady()});await page.locator('img[data-theme-thumbnail-cache]').waitFor({timeout:2000});await page.evaluate(()=>window.deferReady=false);
 await page.evaluate(()=>window.draft(true));await page.waitForFunction(()=>window.mounts===4);assert.equal(await page.locator('img[data-theme-thumbnail-cache]').count(),0);
 fail=true;await page.evaluate(()=>{window.draft(false);window.revise(3)});await page.waitForFunction(()=>window.mounts===5);await page.waitForTimeout(400);assert.equal(await page.locator('img[data-theme-thumbnail-cache]').count(),0);assert.ok(await page.locator('.is-rendered').isVisible());
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});

test('32 张卡片共用显示环境并合并校验，重新进入仍检查源文件',async()=>{
 const out=await build({stdin:{contents:`import React,{useState}from'react';import{createRoot}from'react-dom/client';import{CachedThemeThumbnail}from'./src/components/CachedThemeThumbnail';function App(){const[shown,set]=useState(true);window.show=set;window.ready=[];return <div className="theme-workspace-home" style={{width:720,height:500,overflow:'auto',display:'grid',gridTemplateColumns:'1fr 1fr'}}>{shown&&Array.from({length:32},(_,i)=><CachedThemeThumbnail key={i} themeId={'t'+i} revision={1} preferences={{}}>{ready=>{window.ready[i]=ready;return <div data-live style={{height:112,background:i%2?'red':'blue'}}/>}}</CachedThemeThumbnail>)}</div>}createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':'text/html');res.end(req.url==='/app.js'?out.outputFiles[0].text:'<style>.theme-library-thumbnail{height:112px}</style><div id="root"></div><script src="/app.js"></script>')});await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});
 try{const page=await browser.newPage();const requests=[];const cdp=await page.context().newCDPSession(page);let captures=0;
 await page.exposeFunction('nativeInvoke',async(command,args)=>{
   if(command==='capture_theme_thumbnail_viewport'){captures++;return(await cdp.send('Page.captureScreenshot',{format:'png'})).data}
   requests.push({command,args});return command==='theme_thumbnail_source_versions'?Object.fromEntries(args.themeIds.map(id=>[id,'v1'])):'v1'});
 await page.addInitScript(()=>{window.__TAURI_INTERNALS__={invoke:(c,a)=>window.nativeInvoke(c,a)};window.cardMeasurements=0;const rect=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){if(this.matches('.theme-library-thumbnail-cache'))window.cardMeasurements++;return rect.call(this)}});
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>document.querySelectorAll('[data-live]').length===32);assert.equal(requests.length,1,'32 张卡片应合并成一次本地校验');assert.equal(requests[0].args.themeIds.length,32);assert.equal(await page.evaluate(()=>window.cardMeasurements),0,'切页初始化不应逐卡片同步读取布局');
 await page.evaluate(()=>window.show(false));await page.locator('[data-live]').first().waitFor({state:'detached'});await page.evaluate(()=>window.show(true));await page.waitForFunction(()=>document.querySelectorAll('[data-live]').length===32);assert.equal(requests.length,2,'重新进入需要重新校验源文件');
 await page.evaluate(()=>document.documentElement.style.setProperty('--color-bg','#123456'));await page.waitForTimeout(200);assert.equal(requests.length,3,'软件配色变化后仍合并校验');assert.equal(requests[2].args.themeIds.length,32);assert.equal(await page.evaluate(()=>window.cardMeasurements),0);
 await page.evaluate(()=>window.ready.forEach(ready=>ready()));
 await page.waitForFunction(()=>document.querySelectorAll('[data-theme-thumbnail-cache]').length===8);
 assert.equal(captures,1,'同批可见卡片只截取一次窗口');
 assert.deepEqual(await page.locator('[data-theme-thumbnail-cache]').evaluateAll(images=>images.map(image=>{
   const ctx=document.createElement('canvas').getContext('2d');
   ctx.drawImage(image,0,0);
   return [...ctx.getImageData(20,20,1,1).data].slice(0,3).join(',');
 })),Array.from({length:8},(_,i)=>i%2?'255,0,0':'0,0,255'));
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
