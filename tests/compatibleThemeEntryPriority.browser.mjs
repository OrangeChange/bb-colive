import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {chromium} from 'playwright';

const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/'){res.setHeader('content-type','text/html');res.end(`<iframe style="width:600px;height:600px" src="/${url.searchParams.get('family')}/renderer.html"></iframe>`);return;}
 try{const file=path.join('public',decodeURIComponent(url.pathname.slice(1)));const body=await readFile(file);res.setHeader('content-type',({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html'})[path.extname(file)]||'application/octet-stream');res.end(body);}catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const b=await chromium.launch({headless:true});
try{
 for(const family of ['blivechat','openlive'])for(const prefer of [false,true]){
  const p=await b.newPage();await p.goto(`http://127.0.0.1:${server.address().port}/?family=${family}`);
  const frame=p.frames().find(f=>f.url().includes(`/${family}/renderer.html`));
  await frame.waitForSelector('yt-live-chat-renderer');
  const post=(command,data)=>p.evaluate(({family,command,data})=>document.querySelector('iframe').contentWindow.postMessage({type:family==='blivechat'?'bb-blivechat':'bb-openlive',command,data},location.origin),{family,command,data});
  await post('host',{managed:true,scale:1,tickerEnabled:false,direction:'bottom',renderMode:'output'});
  await post('css',{css:'@keyframes themeEntry{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}} yt-live-chat-text-message-renderer{animation:themeEntry 3s both}'});
  const id=`${family}-${prefer}`,record={method:'onAddText',receivedAt:Date.now(),sequence:1,payload:{id,authorName:'观众',authorType:0,privilegeType:0,content:'主题动画验收',contentParts:[{type:0,text:'主题动画验收'}],avatarUrl:'/media/noface.gif',isMobileVerified:true}};
  await post('hydrate',{records:[record],presentation:{layout:[{kind:'source',eventId:id}],stickyRecords:[],direction:'bottom',contentAlignment:'top',animation:{preset:'slide',durationMs:300,preferThemeAnimation:prefer}}});
  const row=frame.locator(`[data-compatible-event-id="${id}"]`).first();await row.waitFor({state:'attached'});
  try { await frame.waitForFunction(({id,expected})=>document.querySelector(`[data-compatible-event-id="${id}"]`)?.dataset.eventMotion===expected,{id,expected:prefer?'none':'slide'},{timeout:5000}); } catch(error) { console.log(family,prefer,await row.evaluate(e=>({motion:e.dataset.eventMotion,animation:getComputedStyle(e).animationName,animations:e.getAnimations({subtree:true}).map(a=>({name:a.animationName,type:a.constructor.name,timing:a.effect.getTiming(),frames:a.effect.getKeyframes()}))})));throw error; }
  assert.equal(await row.evaluate(e=>getComputedStyle(e).animationName),'themeEntry');
  console.log(family,prefer?'主题优先':'允许叠加','通过');await p.close();
 }
}finally{await b.close();await new Promise(resolve=>server.close(resolve));}
