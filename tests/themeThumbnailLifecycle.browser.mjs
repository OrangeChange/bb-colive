import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';

test('缩略图首次接近时加载，离屏后保留节点，修订后刷新内容', async () => {
  const source = `import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';
    import{useThemeThumbnailDocument,ThemeThumbnailShell}from'./src/components/ThemeThumbnailShell';
    window.loads=[];const load=async id=>{window.loads.push(id);return{themeId:id,revision:window.revision??1}};
    function Thumb({id,revision}){const root=useRef(null);const{document,failed}=useThemeThumbnailDocument({root,themeId:id,revision,load});
      return <div style={{height:200}} data-id={id}><ThemeThumbnailShell root={root} ready={!!document} failed={failed}>{document&&<span data-preview>{document.revision}</span>}</ThemeThumbnailShell></div>}
    function App(){const[r,setR]=useState(1);window.revise=()=>{window.revision=2;setR(2)};return <><Thumb id="first" revision={r}/><div style={{height:1800}}/><Thumb id="last" revision={r}/></>}
    createRoot(document.getElementById('root')).render(<App/>);`;
  const out=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
  const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':'text/html');res.end(req.url==='/app.js'?out.outputFiles[0].text:'<div id="root"></div><script src="/app.js"></script>');});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:800,height:600}});
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('[data-id="first"] [data-preview]').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.loads),['first']);
    await page.evaluate(()=>window.firstPreview=document.querySelector('[data-id="first"] [data-preview]'));
    const duringScroll=await page.evaluate(async()=>{for(let i=0;i<40;i++){window.scrollTo(0,900+i*17);await new Promise(requestAnimationFrame);}return [...window.loads]});
    assert.deepEqual(duringScroll,['first']);
    await page.locator('[data-id="last"] [data-preview]').waitFor();
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(()=>window.firstPreview.isConnected),true);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.locator('[data-id="first"] [data-preview]').waitFor();
    assert.equal(await page.evaluate(()=>window.firstPreview===document.querySelector('[data-id="first"] [data-preview]')),true);
    await page.evaluate(()=>window.revise());
    await page.waitForFunction(()=>document.querySelector('[data-id="first"] [data-preview]')?.textContent==='2');
    assert.deepEqual(await page.evaluate(()=>window.loads),['first','last','first']);
  } finally {await browser.close();await new Promise(r=>server.close(r));}
});

test('可见缩略图逐个初始化，失败后继续，加载状态不画模拟气泡', async () => {
  const source=`import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';import{useThemeThumbnailDocument,ThemeThumbnailShell}from'./src/components/ThemeThumbnailShell';
    window.loads=[];window.ready={};window.fail={};const load=async id=>{window.loads.push(id);return{themeId:id}};
    function Thumb({id}){const root=useRef(null);const{document,failed,onPreviewReady,onPreviewFailure}=useThemeThumbnailDocument({root,themeId:id,revision:1,load,waitForPreview:true});window.ready[id]=onPreviewReady;window.fail[id]=onPreviewFailure;
      return <div data-id={id} style={{height:100}}><ThemeThumbnailShell root={root} failed={failed} ready={!!document&&!failed}>{document&&<span data-preview>{id}</span>}</ThemeThumbnailShell></div>}
    function App(){const[c,setC]=useState(true);window.removeC=()=>setC(false);return <div className="theme-workspace-home" style={{height:500,overflow:'auto'}}><Thumb id="a"/><Thumb id="b"/>{c&&<Thumb id="c"/>}<Thumb id="d"/></div>}
    createRoot(document.getElementById('root')).render(<App/>);`;
  const out=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent'});
  const server=http.createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/app.js'?'application/javascript':'text/html');res.end(req.url==='/app.js'?out.outputFiles[0].text:'<div id="root"></div><script src="/app.js"></script>');});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('[data-id="a"] [data-preview]').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.loads),['a']);
    const loading=page.locator('[data-id="b"] .is-loading');assert.equal(await loading.locator('span').count(),1);assert.ok((await loading.innerText()).includes('正在准备主题预览'));
    await page.evaluate(()=>window.ready.a());await page.locator('[data-id="b"] [data-preview]').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.loads),['a','b']);
    await page.evaluate(()=>window.fail.b());await page.locator('[data-id="c"] [data-preview]').waitFor();
    await page.locator('[data-id="b"] .is-error').waitFor();assert.deepEqual(await page.evaluate(()=>window.loads),['a','b','c']);
    await page.evaluate(()=>window.removeC());await page.locator('[data-id="d"] [data-preview]').waitFor();assert.deepEqual(await page.evaluate(()=>window.loads),['a','b','c','d']);
    await page.evaluate(()=>window.ready.d());
  }finally{await browser.close();await new Promise(r=>server.close(r))}
});
