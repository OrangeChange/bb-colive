import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('自带文档的兼容预览不额外组合未使用的导出 CSS',async()=>{
 const source=`import React from'react';import{createRoot}from'react-dom/client';import{CompatibleThemePreview,registerCompatibleThemeEditingSurface}from'./src/components/CompatibleThemePreview';
  const capability={mode:'laplace',identityPriority:[],parts:{},eventSelectors:{}};const renderer=()=>React.createElement('div',{id:'own-preview'},'真实预览');
  window.compositions=0;const composeCss=()=>{window.compositions++;return '.unused{color:red}'};
  registerCompatibleThemeEditingSurface('laplace',{capability,renderer,composeCss,ownsPreviewDocument:true});
  createRoot(document.getElementById('root')).render(<CompatibleThemePreview document={{themeId:'test',mode:'laplace',settings:{},styles:{baseCss:'',customCss:''}}} capability={capability} renderer={renderer} composeCss={composeCss} thumbnail/>);`;
 const out=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':'text/html');res.end(req.url==='/app.js'?out.outputFiles[0].text:'<div id="root"></div><script src="/app.js"></script>');});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});
 try{const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);await page.locator('#own-preview').waitFor();assert.equal(await page.evaluate(()=>window.compositions),0);assert.equal(await page.locator('iframe').count(),0);
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
