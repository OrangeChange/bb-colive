import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import QRCode from 'qrcode';

const bundle=await build({
  stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
    import {createRoot} from 'react-dom/client';
    import {LiveControlPanel} from './src/liveControl/ui/LiveControlPanel';
    import {useSession} from './src/stores/session';
    import {setUiLanguage} from './src/i18n/index';
    import {createDiagnosticContext,flushAllDiagnosticLogs} from './src/diagnostics/diagnosticLogger';
    import {diagnosticCollection} from './src/diagnostics/collection';
    const records=[];
    const invoke=async(cmd,args)=>{
      if(cmd==='append_log')records.push(...args.lines.trim().split('\\n').map(line=>JSON.parse(line)));
    };
    createDiagnosticContext({invoke});
    window.details=()=>{
      window.__TAURI_INTERNALS__={invoke};
      diagnosticCollection.start(['live-control'],null);
    };
    window.readLogs=async()=>{await flushAllDiagnosticLogs();return records.filter(r=>r.action?.startsWith('verification-'))};
    window.starts=0;
    window.mockFetch=async url=>{
      const start=url.includes('/Room/startLive');
      if(start)window.starts++;
      const data=url.includes('room/GetInfo')?{room_id:123,area_v2_id:1,live_status:0,title:'Test'}:{};
      return {ok:true,status:200,json:async()=>start?window.response:{code:0,data}};
    };
    useSession.setState({session:{mid:'1',cookie:'bili_jct=test'},phase:'loggedIn'});
    window.setLanguage=setUiLanguage;
    createRoot(document.getElementById('root')).render(<LiveControlPanel/>);
  `},
  loader:{'.svg':'text'},external:['/laplace/*'],minify:true,define:{'import.meta.hot':'undefined','process.env.NODE_ENV':'"production"','import.meta.env.DEV':'false'},
  bundle:true,write:false,outfile:'panel.js',jsx:'automatic',plugins:[{name:'offline',setup(b){
    b.onLoad({filter:/\.css$/},async args=>args.suffix==='?raw'?{contents:'',loader:'text'}:undefined);
    b.onResolve({filter:/^@tauri-apps\/plugin-http$/},()=>({path:'http',namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const fetch=(...args)=>window.mockFetch(...args)'}));
  }}]
});
const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
try{
 const page=await browser.newPage();
 page.setDefaultTimeout(5000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({contentType:'text/html',body:'<div id="root"></div>'}):r.abort());
 await page.goto('http://localhost/');
 await page.addStyleTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.css')).text});
 await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
 const start=page.locator('.lc-footer-actions button').last();
 const dialog=page.getByRole('dialog');
 const feedback=page.locator('.lc-feedback');
 const qr='https://live.bilibili.com/verify?token=test';
 const image=await QRCode.toDataURL(qr,{width:232,margin:4});
 let count=0;
 try{
  const middle='https://www.bilibili.com/blackboard/live/face-auth-middle.html?source_event=400&mid=1';
  for(const [lang,response,expected=image] of [
   ['zh-CN',{code:60043,data:null},await QRCode.toDataURL(middle,{width:232,margin:4})],
   ['zh-CN',{code:60024,data:{qr}}],
   ['zh-Hant',{code:0,data:{need_face_auth:1,qrcode:image,link:qr}}],
   ['en',{code:60024,data:{qrcode:image.split(',')[1]}}],
   ['ja',{code:60024,data:{qr,face_auth_url:qr}}]
  ]){
   if(count===1)await page.evaluate(()=>window.details());
   await page.evaluate(([l,r])=>{window.setLanguage(l);window.response=r},[lang,response]);
   await start.click();count++;
   const img=dialog.locator('img');
   await img.waitFor();
   assert.ok(await img.evaluate(async(e,expected)=>{
    const reference=new Image();
    reference.src=expected;
    await Promise.all([e.decode(),reference.decode()]);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=232;
    const pixels=image=>{
     const ctx=canvas.getContext('2d');
     ctx.drawImage(image,0,0);
     return ctx.getImageData(0,0,232,232).data;
    };
    const actual=pixels(e),want=pixels(reference);
    return actual.every((v,i)=>v===want[i]);
   },expected));
   assert.ok(await img.evaluate(async e=>{await e.decode();return e.naturalWidth===232}));
   assert.equal(await dialog.locator('button').count(),response.data?.link||response.data?.face_auth_url?2:1);
   await page.keyboard.press('Escape');
   await dialog.waitFor({state:'hidden'});
   await feedback.locator('button').first().click();
   await dialog.waitFor();
   await page.keyboard.press('Escape');
   await feedback.locator('button').last().click();
   await feedback.waitFor({state:'hidden'});
   assert.equal(await page.evaluate(()=>window.starts),count);
  }
  for(const data of [{url:qr},{}]){
   await page.evaluate(data=>{window.response={code:60024,data}},data);
   await start.click();count++;
   await feedback.waitFor();
   assert.equal(await dialog.count(),0);
   assert.equal(await feedback.locator('button').count(),data.url?2:1);
   await feedback.locator('button').last().click();
  }
  assert.equal(await page.evaluate(()=>window.starts),count);
  assert.equal(await page.evaluate(()=>/face-auth-middle|token=test/.test(JSON.stringify(localStorage))),false);
  for(const [bad,action] of [['data:image/png;base64,broken','verification-image'],['q'.repeat(5000),'verification-generate']]){
   await page.evaluate(qr=>{window.response={code:60024,data:{qr}}},bad);
   await start.click();count++;
   await dialog.waitFor();
   await page.waitForFunction(async action=>(await window.readLogs()).some(r=>r.action===action&&r.outcome==='failure'),action);
   await page.keyboard.press('Escape');
   await feedback.locator('button').last().click();
  }
  const records=await page.evaluate(()=>window.readLogs());
  const first=records.find(r=>r.action==='verification-required'&&r.data.remoteCode===60043);
  assert.equal(first.data.source,'account-link');
  assert.equal(first.data.hasQr,false);
  assert.equal(first.data.hasLink,false);
  assert.ok(first.requestId);
  for(const action of ['verification-dialog','verification-generate','verification-image']){
   assert.ok(records.some(r=>r.kind==='app'&&r.action===action&&r.requestId===first.requestId));
   assert.ok(records.some(r=>r.kind==='source'&&r.collectionId&&r.action===action));
  }
  assert.ok(records.some(r=>r.data.type==='need_face_auth'&&r.data.remoteCode===0&&r.data.hasLink&&r.data.hasQr));
  assert.ok(records.some(r=>r.data.source==='missing'));
  assert.ok(records.some(r=>r.data.source==='platform-link'));
  assert.doesNotMatch(JSON.stringify(records),/token=test|face-auth-middle|base64|bili_jct|private-qr|https?:/);
  assert.equal(await page.evaluate(()=>window.starts),count);
  assert.deepEqual(errors,[]);
  console.log('开播验证弹窗、四语、扫码内容、关闭重开、仅链接、缺失入口、无自动重发均通过');
 }catch(e){console.log(errors.slice(0,3),await page.locator('body').innerText().then(s=>s.slice(-220)));throw e}
}finally{await browser.close()}
