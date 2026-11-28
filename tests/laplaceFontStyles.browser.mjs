import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('动态样式复用浏览器解析结果，保留嵌套远程字体预加载和清理',async()=>{
 const source=`import React,{useState}from'react';import{createRoot}from'react-dom/client';import postcss from'postcss';import{useOriginalStyle}from'./src/compat/laplace/renderer/independent/platform';
   window.parseCount=0;const parse=postcss.parse;postcss.parse=(...args)=>{window.parseCount++;return parse(...args)};
   function Style(){useOriginalStyle(()=>'@layer default{@font-face{font-family:Remote;src:local("Arial"),url("https://fonts.invalid/test.woff2") format("woff2")}@media(min-width:0px){@font-face{font-family:Same;src:url("https://fonts.invalid/test.woff2")}@font-face{font-family:Local;src:url(data:font/woff2;base64,AAAA)}}.probe{color:rgb(1,2,3)}}','test');return <span className="probe">样式</span>}
   function App(){const[on,setOn]=useState(true);window.removeStyle=()=>setOn(false);return on?<Style/>:null}createRoot(document.getElementById('root')).render(<App/>);`;
 const out=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':'text/html');res.end(req.url==='/app.js'?out.outputFiles[0].text:'<div id="root"></div><script src="/app.js"></script>');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});
 try{const page=await browser.newPage();await page.route('https://fonts.invalid/**',r=>r.abort());await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>document.querySelector('#dynamic-test'));
  assert.equal(await page.evaluate(()=>window.parseCount),0);
  assert.equal(await page.locator('link[as="font"]').count(),1);assert.equal(await page.locator('link[as="font"]').getAttribute('href'),'https://fonts.invalid/test.woff2');
  assert.equal(await page.locator('.probe').evaluate(e=>getComputedStyle(e).color),'rgb(1, 2, 3)');await page.evaluate(()=>window.removeStyle());await page.waitForFunction(()=>!document.querySelector('#dynamic-test'));assert.equal(await page.locator('link[as="font"]').count(),0);
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
