import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('三套兼容缩略图按真实完成回调顺序加载',async()=>{
 const source=`import React from'react';import{createRoot}from'react-dom/client';import{BlivechatPreview}from'./src/compat/blivechat/register';import{OpenLivePreview}from'./src/compat/openlive/register';import './src/compat/laplace/register';import{CompatibleThemeThumbnail}from'./src/components/CompatibleThemePreview';
  window.ready=[];window.hydrated=[];addEventListener('message',e=>{if(e.data?.command==='hydrated')window.hydrated.push(e.data.type)});
  const modes=['blivechat','blivechat-open','laplace'];const load=async mode=>({themeId:mode,mode,settings:{},styles:{baseCss:'',customCss:'',visualCss:''},assets:[]});
  createRoot(document.getElementById('root')).render(React.createElement('div',{className:'theme-workspace-home',style:{height:600,overflow:'auto'}},...modes.map(mode=>React.createElement('div',{key:mode,style:{width:400,height:160}},React.createElement(CompatibleThemeThumbnail,{mode,themeId:mode,revision:1,load,onPreviewReady:()=>window.ready.push(mode)})))));`;
 const out=await build({loader:{'.png':'dataurl','.svg':'dataurl','.webp':'dataurl','.gif':'dataurl'},stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,outfile:'fixture.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent',plugins:[{name:'raw-assets',setup(b){b.onLoad({filter:/\.(css|html)$/},async args=>['?raw','?inline'].includes(args.suffix)?{contents:await fs.readFile(args.path,'utf8'),loader:'text'}:undefined)}}]});
 const js=out.outputFiles.find(f=>f.path.endsWith('.js')).text;
 const server=http.createServer(async(req,res)=>{try{if(req.url==='/app.js'){res.setHeader('Content-Type','application/javascript');res.end(js);return}if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<div id="root"></div><script src="/app.js"></script>');return}const file=path.join('public',new URL(req.url,'http://localhost').pathname);res.setHeader('Content-Type',({'.js':'application/javascript','.mjs':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json'})[path.extname(file)]??'application/octet-stream');res.end(await fs.readFile(file))}catch{res.statusCode=404;res.end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});
 try{const page=await browser.newPage();page.setDefaultTimeout(12000);await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.ready.length===3);assert.deepEqual(await page.evaluate(()=>window.ready),['blivechat','blivechat-open','laplace']);
 }finally{await browser.close();await new Promise(r=>server.close(r))}
});
