import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {attachConnection} from './validate-live-functions.mjs';

async function attachStores(cdp){
  const p=await cdp.send('Runtime.evaluate',{expression:'Function.prototype'});
  const all=await cdp.send('Runtime.queryObjects',{prototypeObjectId:p.result.objectId});
  const r=await cdp.send('Runtime.callFunctionOn',{objectId:all.objects.objectId,functionDeclaration:`function(){for(const candidate of this){if(typeof candidate!=='function'||typeof candidate.getState!=='function'||typeof candidate.setState!=='function'||typeof candidate.subscribe!=='function'||typeof candidate.getInitialState!=='function')continue;const s=candidate.getState();if(typeof s.setVoiceSettings==='function')window.remainingVoice=candidate;if(typeof s.startLogin==='function'&&typeof s.restore==='function')window.remainingSession=candidate;if(typeof s.setContext==='function'&&typeof s.submit==='function'&&s.drafts)window.remainingComposer=candidate;}return {voice:!!window.remainingVoice,session:!!window.remainingSession,composer:!!window.remainingComposer};}`,returnByValue:true});
  await cdp.send('Runtime.releaseObject',{objectId:all.objects.objectId});
  assert(!r.exceptionDetails);assert(r.result.value.voice&&r.result.value.session&&r.result.value.composer);
}

async function attachRoomConnection(cdp){
  const p=await cdp.send('Runtime.evaluate',{expression:'Function.prototype'});
  const all=await cdp.send('Runtime.queryObjects',{prototypeObjectId:p.result.objectId});
  const found=await cdp.send('Runtime.callFunctionOn',{objectId:all.objects.objectId,functionDeclaration:'function(){for(const candidate of this)if(typeof candidate?.prototype?.reconcileLiveStatus==="function"&&typeof candidate.prototype.disconnect==="function")return candidate.prototype;}',returnByValue:false});
  assert(found.result.objectId,'找到实际直播连接类型');
  const instances=await cdp.send('Runtime.queryObjects',{prototypeObjectId:found.result.objectId});
  const chosen=await cdp.send('Runtime.callFunctionOn',{objectId:instances.objects.objectId,functionDeclaration:'function(){window.remainingRoomConnection=this.find(c=>c.isConnected&&!c.closedByUser&&c.ctx?.roomId===window.acceptanceConnection.getState().state.roomId&&c.live?.connection?.ws?.readyState===1);return !!window.remainingRoomConnection;}',returnByValue:true});
  assert(chosen.result.value,'找到当前已连接的直播实例');
  for(const id of [instances.objects.objectId,found.result.objectId,all.objects.objectId,p.result.objectId])await cdp.send('Runtime.releaseObject',{objectId:id});
}

export async function validateLiveRemaining({launch,save,pause,output}){
  const instance=await launch(),{page,cdp}=instance,mode=process.env.LIVE_FUNCTION_MODE||'shared';
  const result={mode,checks:[],errors:[]};page.on('pageerror',e=>result.errors.push(e.message));
  const check=async(name,run)=>{if(process.env.LIVE_REMAINING_CHECKS&&!process.env.LIVE_REMAINING_CHECKS.split(',').includes(name))return;try{const data=await run();result.checks.push({name,passed:true,data});}catch(e){result.checks.push({name,passed:false,error:e.stack});await page.screenshot({path:fileURLToPath(new URL(`remaining-${mode}-${result.checks.length}.png`,output))});}await save(`remaining-${mode}-progress.json`,result);};
  try{
    await page.waitForFunction(()=>window.laplaceWorkbench&&window.laplaceWorkbench.phase()!=='restoring');
    await attachConnection(instance);await attachStores(cdp);
    result.account=await page.evaluate(()=>{const s=remainingSession.getState();return{phase:s.phase,hasSession:!!s.session,hasCookie:!!s.session?.cookie,hasRealUser:!!s.session?.mid&&s.session.mid!=='0'};});
    if(process.env.LIVE_REMAINING_LOGIN==='1'){
      console.log('隔离程序已打开，等待手动扫码登录。');
      await page.waitForFunction(()=>remainingSession.getState().phase==='loggedIn'&&!!remainingSession.getState().session?.cookie,{},{timeout:600000});
      result.login={completed:true};console.log('隔离登录已完成并保存。');return;
    }
    if(process.env.LIVE_REMAINING_INSPECT==='1'){console.log(JSON.stringify(result));return;}
    await page.evaluate(async mode=>{window.remainingActualSession=remainingSession.getState().session;await laplaceWorkbench.prepare(1000,mode);if(window.remainingActualSession?.cookie)remainingSession.setState({phase:'loggedIn',session:window.remainingActualSession});window.remainingReplaySamples=acceptanceConnection.getState().events;},mode);
    const expand=page.getByRole('button',{name:'展开功能面板',exact:true});if(await expand.isVisible())await expand.click();
    await page.getByRole('radio',{name:'布局：多区',exact:true}).click();await pause(700);
    const host=page.locator(mode==='shared'?'[data-laplace-shared-feed]':'[data-blc-shared-feed]').first(),area=host.locator('.event-area').first(),row=area.locator('.event-row-slot[data-index]').last();
    const eventId=await row.getAttribute('data-event-id');
    const open=async()=>{await row.hover({position:{x:4,y:4}});await row.getByRole('button',{name:'打开事件菜单',exact:true}).click();};
    await check('回复目标与草稿',async()=>{
      await open();await page.getByRole('menuitem',{name:'回复该用户',exact:true}).click();await pause(250);
      const expected=await page.evaluate(id=>acceptanceConnection.getState().events.find(e=>e.id===id).user,eventId);
      const draft=await page.evaluate(()=>{const s=remainingComposer.getState();return{context:s.context,open:s.open,draft:s.drafts[s.context]};});
      assert.equal(draft.draft.reply.uid,expected.uid);assert.equal(draft.draft.reply.name,expected.uname);
      const input=page.getByRole('textbox',{name:'弹幕内容',exact:true});await input.fill('隔离验收草稿，不发送');
      await page.getByRole('button',{name:'取消回复',exact:true}).click();assert.equal(await page.evaluate(()=>{const s=remainingComposer.getState();return s.drafts[s.context].reply;}),undefined);
      assert.equal(await page.evaluate(()=>{const s=remainingComposer.getState();return s.drafts[s.context].text;}),'隔离验收草稿，不发送');await input.fill('');return{targetUid:expected.uid,sendExecuted:false};
    });
    await check('系统剪贴板复制结果',async()=>{
      const original=execFileSync('powershell.exe',['-NoProfile','-Command','[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Clipboard -Raw'],{encoding:'utf8',windowsHide:true});
      try{await open();await page.getByRole('menuitem',{name:'复制内容',exact:true}).click();await pause(150);const actual=execFileSync('powershell.exe',['-NoProfile','-Command','[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-Clipboard -Raw'],{encoding:'utf8',windowsHide:true}).trimEnd();const expected=await page.evaluate(id=>acceptanceConnection.getState().events.find(e=>e.id===id).text,eventId);assert.equal(actual,expected);return{matched:true};}
      finally{execFileSync('powershell.exe',['-NoProfile','-Command','[Console]::InputEncoding=[System.Text.Encoding]::UTF8; $value=[Console]::In.ReadToEnd(); if ($value.Length) { Set-Clipboard -Value $value } else { Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::Clear() }'],{input:original,encoding:'utf8',windowsHide:true});}
    });
    await check('菜单语音实际合成与播放',async()=>{
      const setup=await page.evaluate(async()=>{
        window.remainingVoiceSnapshot=remainingVoice.getState();window.remainingTts={calls:[],finished:0};
        const api=window.__TAURI_INTERNALS__;
        window.remainingTtsListener=await api.invoke('plugin:event|listen',{event:'tts-audio-finished',target:{kind:'Any'},handler:api.transformCallback(()=>remainingTts.finished++)});
        const voices=await api.invoke('list_windows_voices');if(!voices.length)throw Error('系统没有可用的本地语音');
        const voice=voices.find(v=>String(v.language).startsWith('zh'))||voices[0],s=remainingVoice.getState();
        s.setVoiceSettings({engine:'windows-system',engineVoices:{...s.engineVoices,'windows-system':voice.name},outputScope:'host',monitorDeviceId:null,playbackGain:.2,personalBroadcast:{...s.personalBroadcast,enabled:false}});
        return{voices:voices.length};
      });
      let ttsBreakpoint;
      try{
        await cdp.send('Debugger.enable');const invoke=await cdp.send('Runtime.evaluate',{expression:'window.__TAURI_INTERNALS__.invoke'});
        ttsBreakpoint=(await cdp.send('Debugger.setBreakpointOnFunctionCall',{objectId:invoke.result.objectId,condition:"(cmd==='synthesize_windows_speech' && (window.remainingTts.calls.push({command:cmd,text:payload.text}),false)) || (cmd==='play_tts_audio' && (window.remainingTts.calls.push({command:cmd,bytes:payload.audio.length}),false))"})).breakpointId;
        await open();await page.getByRole('menuitem',{name:'语音播报',exact:true}).click();
        await page.waitForFunction(()=>remainingTts.finished>0,{},{timeout:30000});
        const data=await page.evaluate(()=>remainingTts);assert(data.calls.some(c=>c.command==='synthesize_windows_speech'));assert(data.calls.some(c=>c.command==='play_tts_audio'&&c.bytes>44));return{...setup,...data};
      }finally{
        if(ttsBreakpoint)await cdp.send('Debugger.removeBreakpoint',{breakpointId:ttsBreakpoint});
        await page.evaluate(async()=>{if(window.remainingVoiceSnapshot)remainingVoice.getState().setVoiceSettings(window.remainingVoiceSnapshot);if(window.remainingTtsListener!==undefined)await __TAURI_INTERNALS__.invoke('plugin:event|unlisten',{event:'tts-audio-finished',eventId:window.remainingTtsListener});});
      }
    });
    if(process.env.LIVE_REMAINING_SEND==='1')await check('自己直播间实际回复发送',async()=>{
      const text=({shared:'验收LAPLACE回复',blivechat:'验收BLC原版回复','blivechat-open':'验收BLC开放版回复'})[mode];assert(text);
      await page.evaluate(()=>{window.remainingSendTemplate=structuredClone(acceptanceConnection.getState().events.find(e=>e.msgType===0));const s=remainingSession.getState().session;acceptanceConnection.getState().connect('645306',s.cookie,s.mid);});
      await page.waitForFunction(()=>['connected','error'].includes(acceptanceConnection.getState().state.status),{},{timeout:60000});
      const state=await page.evaluate(()=>({status:acceptanceConnection.getState().state.status,room:acceptanceConnection.getState().state.roomId}));assert.equal(state.status,'connected');assert.equal(state.room,645306,'实际发送只能在用户自己的直播间');await attachRoomConnection(cdp);
      const id=await page.evaluate(()=>{const s=remainingSession.getState().session,e=remainingSendTemplate,id=`remaining-own-reply-${Date.now()}`;e.id=id;delete e.reactKey;delete e.dedupe;e.roomId=645306;e.ts=Date.now();e.text='验收回复目标';e.user={uid:String(s.mid),uname:s.uname,guardLevel:0};e.laplace.event={...e.laplace.event,id,uid:Number(s.mid),username:s.uname,origin:645306,message:e.text,timestamp:e.ts,timestampNormalized:e.ts};remainingRoomConnection.cb.onEvent(e);return id;});
      const ownRow=page.locator(`.event-row-slot[data-index][data-event-id="${id}"]`);await ownRow.waitFor();await ownRow.hover({position:{x:4,y:4}});await ownRow.getByRole('button',{name:'打开事件菜单',exact:true}).click();await page.getByRole('menuitem',{name:'回复该用户',exact:true}).click();
      const input=page.getByRole('textbox',{name:'弹幕内容',exact:true});await input.fill(text);
      await page.evaluate(text=>{window.remainingApprovedSend=text;window.remainingSendAudit=[];window.remainingAuditSend=request=>{
        const body=new TextDecoder().decode(Uint8Array.from(request.body));
        const value=name=>body.match(new RegExp('name="'+name+'"\r\n\r\n([\\s\\S]*?)\r\n'))?.[1];
        const room=value('roomid'),msg=value('msg'),reply=value('reply_mid'),allowed=room==='645306'&&msg===remainingApprovedSend&&reply===String(remainingSession.getState().session.mid);
        remainingSendAudit.push({roomId:room,text:msg,replyMatchesSelf:reply===String(remainingSession.getState().session.mid),allowed});return allowed;
      };},text);
      await cdp.send('Debugger.enable');const invoke=await cdp.send('Runtime.evaluate',{expression:'window.__TAURI_INTERNALS__.invoke'});
      await cdp.send('Debugger.setBreakpointOnFunctionCall',{objectId:invoke.result.objectId,condition:"cmd==='prepare_live_http'&&payload.request.kind==='send'&&(()=>{if(!window.remainingAuditSend(payload.request)){cmd='plugin:app|identifier';payload={};}return false;})()"});
      assert.equal(await page.evaluate(()=>acceptanceConnection.getState().state.roomId),645306);
      await page.getByRole('button',{name:'发送',exact:true}).click();
      await page.waitForFunction(()=>{const s=remainingComposer.getState();return s.drafts[s.context]?.status&&s.drafts[s.context].status!=='sending';},{},{timeout:45000});
      const outcome=await page.evaluate(()=>{const s=remainingComposer.getState();return{status:s.drafts[s.context]?.status,audit:remainingSendAudit};});result.sendOutcome=outcome;assert.equal(outcome.audit.length,1,'每套样式只提交一次');assert(outcome.audit[0].allowed,'请求房间、正文与回复目标已核对');assert.equal(outcome.status,'sent','服务端确认发送成功');
      await page.waitForFunction(text=>acceptanceConnection.getState().events.some(e=>e.roomId===645306&&e.text===text&&e.user?.uid===String(remainingSession.getState().session.mid)),text,{timeout:20000});const echoId=await page.evaluate(text=>{const e=acceptanceConnection.getState().events.find(e=>e.roomId===645306&&e.text===text&&e.user?.uid===String(remainingSession.getState().session.mid));return e.reactKey??e.id;},text);await page.locator(`.event-row-slot[data-index][data-event-id="${echoId}"]`).waitFor();return{...outcome,echoReceived:true,echoRendered:true};
    });
    if(process.env.LIVE_REMAINING_CONNECT==='1'){
      await check('真实直播接收与共享列表显示',async()=>{
        assert(result.account.hasCookie,'需要已登录的隔离账号');
        await page.evaluate(()=>{window.remainingLiveStates=[];window.remainingSeen=new Set(acceptanceConnection.getState().events.map(e=>e.id));window.remainingRoomConnection=null;window.remainingLiveStop=acceptanceConnection.subscribe(s=>{const status=s.state.status;if(remainingLiveStates.at(-1)!==status)remainingLiveStates.push(status);});const s=remainingSession.getState().session;acceptanceConnection.getState().connect('545068',s.cookie,s.mid);});
        await page.waitForFunction(()=>['connected','error'].includes(acceptanceConnection.getState().state.status),{},{timeout:60000});
        const state=await page.evaluate(()=>acceptanceConnection.getState().state);assert.equal(state.status,'connected',state.message);
        await page.waitForFunction(()=>acceptanceConnection.getState().events.some(e=>!remainingSeen.has(e.id)&&! /^(isolation-|function-|remaining-)/.test(e.id)&&[0,1,2,3,10].includes(e.msgType)),{},{timeout:30000});
        await pause(500);const data=await page.evaluate(()=>{const events=acceptanceConnection.getState().events.filter(e=>!remainingSeen.has(e.id)&&! /^(isolation-|function-|remaining-)/.test(e.id));return{roomId:acceptanceConnection.getState().state.roomId,incoming:events.length,danmu:events.filter(e=>e.msgType===0).length,states:remainingLiveStates,rendered:(()=>{const ids=[];const walk=root=>{for(const row of root.querySelectorAll('.event-row-slot[data-index]'))ids.push(row.dataset.eventId);for(const node of root.querySelectorAll('*'))if(node.shadowRoot)walk(node.shadowRoot);};for(const host of document.querySelectorAll('[data-laplace-shared-feed],[data-blc-shared-feed]'))if(host.shadowRoot)walk(host.shadowRoot);return ids.filter(id=>events.some(e=>(e.reactKey??e.id)===id)).length;})()};});
        assert(data.rendered>0,'真实新事件已挂载到共享列表');await attachRoomConnection(cdp);return data;
      });
      if(await page.evaluate(()=>!!window.remainingRoomConnection)){
        await check('真实直播连续接收60秒',async()=>{
          await page.evaluate(()=>window.remainingContinuousSeen=new Set(acceptanceConnection.getState().events.map(e=>e.id)));await pause(60000);
          const data=await page.evaluate(()=>({roomId:acceptanceConnection.getState().state.roomId,status:acceptanceConnection.getState().state.status,incoming:acceptanceConnection.getState().events.filter(e=>!remainingContinuousSeen.has(e.id)).length,hosts:document.querySelectorAll('[data-laplace-shared-feed],[data-blc-shared-feed]').length}));assert.equal(data.status,'connected');assert(data.incoming>0);assert.equal(data.hosts,5);return{seconds:60,...data};
        });
        await check('真实直播断线重连',async()=>{
          await page.evaluate(()=>{window.remainingBeforeReconnect=new Set(acceptanceConnection.getState().events.map(e=>e.id));window.remainingReconnectTrace=[];const live=remainingRoomConnection.live,ws=live.connection.ws;for(const event of ['close','error','open'])ws.addEventListener(event,e=>remainingReconnectTrace.push({layer:'native',event:e.type,code:e.code,state:ws.readyState}));for(const event of ['close','error','open','live'])live.addEventListener(event,e=>remainingReconnectTrace.push({layer:'sdk',event:e.type}));live.connection.close();});
          await page.waitForFunction(()=>remainingLiveStates.includes('reconnecting'),{},{timeout:15000});
          await page.waitForFunction(()=>acceptanceConnection.getState().state.status==='connected',{},{timeout:60000});
          await page.waitForFunction(()=>acceptanceConnection.getState().events.some(e=>!remainingBeforeReconnect.has(e.id)),{},{timeout:30000});
          return page.evaluate(()=>({states:remainingLiveStates,trace:remainingReconnectTrace,receivedAfterReconnect:acceptanceConnection.getState().events.filter(e=>!remainingBeforeReconnect.has(e.id)).length}));
        });
        await check('真实房间切换与返回',async()=>{
          await page.evaluate(()=>{const s=remainingSession.getState().session;acceptanceConnection.getState().connect('2233',s.cookie,s.mid);});
          await page.waitForFunction(()=>['connected','error'].includes(acceptanceConnection.getState().state.status),{},{timeout:60000});
          const away=await page.evaluate(()=>acceptanceConnection.getState().state);assert.equal(away.status,'connected',away.message);assert.notEqual(away.roomId,545068);
          await page.evaluate(()=>{const s=remainingSession.getState().session;acceptanceConnection.getState().connect('545068',s.cookie,s.mid);});
          await page.waitForFunction(()=>acceptanceConnection.getState().state.status==='connected'&&acceptanceConnection.getState().state.roomId===545068,{},{timeout:60000});await attachRoomConnection(cdp);
          return{switchedRoom:away.roomId,returnedRoom:545068};
        });
      }
    }
    if(process.env.LIVE_REMAINING_EFFECTS==='1'&&await page.evaluate(()=>!!window.remainingRoomConnection)){
      const giftSample=JSON.parse((await readFile(new URL('../.superpowers/live-gift-effect-sample.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));
      const guardSample=JSON.parse((await readFile(new URL('../.superpowers/live-guard-effect-sample.json',import.meta.url),'utf8')).replace(/^\uFEFF/,''));
      await page.evaluate(()=>{
        window.remainingEffectSettings={gift:acceptanceGeneral.getState().showLiveGiftEffect,guard:acceptanceGeneral.getState().showLiveGuardEffect};
        acceptanceGeneral.getState().setShowLiveGiftEffect(true);acceptanceGeneral.getState().setShowLiveGuardEffect(true);
        window.remainingFx={videos:[],draws:0,colored:0,sequence:0};
        const create=Document.prototype.createElement;Document.prototype.createElement=function(...args){const n=create.apply(this,args);if(String(args[0]).toLowerCase()==='video')remainingFx.videos.push(n);return n;};
        for(const p of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){const draw=p.drawArrays;p.drawArrays=function(...args){const r=draw.apply(this,args);if(this.canvas.closest('.gift-effect-overlay')){remainingFx.draws++;if(remainingFx.draws%20===0){const pixels=new Uint8Array(this.drawingBufferWidth*this.drawingBufferHeight*4);this.readPixels(0,0,this.drawingBufferWidth,this.drawingBufferHeight,this.RGBA,this.UNSIGNED_BYTE,pixels);if(pixels.some((v,i)=>i%4!==3&&v>8))remainingFx.colored++;}}return r;};}
      });
      const inject=async(kind,suffix)=>page.evaluate(({kind,suffix,giftId,effectId})=>{
        const state=acceptanceConnection.getState(),base=structuredClone(window.remainingReplaySamples.find(e=>e.msgType===(kind==='guard'?3:1))),id=`remaining-${kind}-${suffix}-${Date.now()}`;
        base.id=id;delete base.reactKey;delete base.dedupe;base.ts=Date.now();base.roomId=545068;base.user={uid:String(987000000+(++remainingFx.sequence)),uname:'特效验收用户',avatar:'/media/noface.gif',guardLevel:1};base.text='现场自动特效验收';
        if(kind==='guard'){base.gift=undefined;base.guard={level:1,count:1,unit:'月',price:138000,priceRmb:138,action:'开通',effect:{source:0,roomEffectId:effectId,blocked:false,isSelf:false}};}
        else{base.guard=undefined;base.gift={id:giftId,name:'自动特效验收礼物',count:1,price:30000,total:30000,totalRmb:30,coinType:'gold',effect:2,effectId};}
        base.laplace.event={...base.laplace.event,id,type:kind==='guard'?'toast':'gift',uid:Number(base.user.uid),username:base.user.uname,message:base.text,timestamp:base.ts,timestampNormalized:base.ts,giftId,giftName:'自动特效验收礼物',giftAmount:1,price:30000,priceNormalized:30};
        remainingRoomConnection.cb.onEvent(base);return id;
      },{kind,suffix,giftId:giftSample.bind_gift_ids[0],effectId:kind==='guard'?guardSample.id:giftSample.id});
      const active=async src=>{await page.waitForFunction(src=>remainingFx.videos.some(v=>v.src===src&&!v.paused&&v.currentTime>.15),src,{timeout:25000});};
      const ended=async before=>{await page.waitForFunction(before=>remainingFx.videos.slice(before).some(v=>v.ended&&!v.isConnected)&&!document.querySelector('.gift-effect-player-host'),before,{timeout:30000});};
      try{
        for(const [kind,sample,name] of [['gift',giftSample,'自动礼物特效实际播放'],['guard',guardSample,'大航海自动特效实际播放']])await check(name,async()=>{
          const before=await page.evaluate(()=>remainingFx.videos.length),colored=await page.evaluate(()=>remainingFx.colored);const id=await inject(kind,'auto');await active(sample.web_mp4);await page.screenshot({path:fileURLToPath(new URL(`remaining-${mode}-${kind}-auto.png`,output))});await ended(before);const evidence=await page.evaluate(before=>({videos:remainingFx.videos.slice(before).map(v=>({src:v.src,ended:v.ended,connected:v.isConnected})),colored:remainingFx.colored,draws:remainingFx.draws}),before);assert(evidence.colored>colored);return{eventId:id,resource:sample.id,...evidence};
        });
        await check('特效资源失败后恢复播放',async()=>{
          await page.route(giftSample.web_mp4_json,route=>route.fulfill({status:503,body:'unavailable'}),{times:1});
          const response=page.waitForResponse(r=>r.url()===giftSample.web_mp4_json&&r.status()===503,{timeout:15000});await inject('gift','resource-error');await response;
          await page.waitForFunction(()=>!document.querySelector('.gift-effect-player-host'),{},{timeout:10000});
          const before=await page.evaluate(()=>remainingFx.videos.length);await inject('gift','resource-recover');await active(giftSample.web_mp4);await ended(before);return{failureStatus:503,recoveryPlayed:true};
        });
        await check('切房取消特效且返回不重播',async()=>{
          const before=await page.evaluate(()=>remainingFx.videos.length);await inject('guard','cancel');await active(guardSample.web_mp4);
          await page.evaluate(()=>{const s=remainingSession.getState().session;acceptanceConnection.getState().connect('2233',s.cookie,s.mid);});
          await page.waitForFunction(()=>!document.querySelector('.gift-effect-player-host'),{},{timeout:15000});
          const cancelled=await page.evaluate(before=>remainingFx.videos.slice(before).some(v=>!v.ended&&!v.isConnected),before);assert(cancelled,'正在播放的视频被取消并移除');
          await page.waitForFunction(()=>acceptanceConnection.getState().state.status==='connected',{},{timeout:60000});
          const after=await page.evaluate(()=>remainingFx.videos.length);await page.evaluate(()=>{const s=remainingSession.getState().session;acceptanceConnection.getState().connect('545068',s.cookie,s.mid);});
          await page.waitForFunction(()=>acceptanceConnection.getState().state.status==='connected'&&acceptanceConnection.getState().state.roomId===545068,{},{timeout:60000});await pause(800);
          assert.equal(await page.evaluate(src=>remainingFx.videos.filter(v=>v.src===src).length,guardSample.web_mp4),await page.evaluate(({after,src})=>remainingFx.videos.slice(0,after).filter(v=>v.src===src).length,{after,src:guardSample.web_mp4}),'返回房间不重播已取消的特效');return{cancelled:true,replayed:false};
        });
      }finally{result.effectsEvidence=await page.evaluate(()=>({videos:remainingFx.videos.map(v=>({src:v.src,time:v.currentTime,ended:v.ended,connected:v.isConnected})),draws:remainingFx.draws,colored:remainingFx.colored}));await page.unrouteAll();await page.evaluate(()=>{const s=window.remainingEffectSettings;if(s){acceptanceGeneral.getState().setShowLiveGiftEffect(s.gift);acceptanceGeneral.getState().setShowLiveGuardEffect(s.guard);}});}
    }
    result.reconnectTrace=await page.evaluate(()=>({events:window.remainingReconnectTrace??[],states:window.remainingLiveStates??[]}));
    if(process.env.LIVE_REMAINING_OPENER==='1')await check('系统打开本人直播间链接',async()=>{
      const url='https://live.bilibili.com/645306';await page.evaluate(url=>__TAURI_INTERNALS__.invoke('plugin:opener|open_url',{url}),url);return{url,nativeOpenCompleted:true};
    });
    if(process.env.LIVE_REMAINING_UI==='1'){
      await page.getByRole('button',{name:'打开设置',exact:true}).click();await pause(300);
      await check('历史设置分类菜单对齐',async()=>{
        const trigger=page.locator('.settings-section-navigator');await trigger.click();const menu=page.getByRole('listbox',{name:'设置分类',exact:true});const a=await trigger.boundingBox(),b=await menu.boundingBox();result.settingsMenu={trigger:a,menu:b,leftDifference:b.x-a.x,rightDifference:b.x+b.width-a.x-a.width,options:await menu.getByRole('option').allTextContents()};await save('settings-menu-alignment.json',result.settingsMenu);await page.screenshot({path:fileURLToPath(new URL('settings-menu-alignment.png',output))});await page.keyboard.press('Escape');assert(Math.abs(b.x-a.x)<1,'分类菜单应按既有约定与触发器左对齐');return result.settingsMenu;
      });
      await check('表面颜色浮层关闭与焦点',async()=>{
        const navigator=page.locator('.settings-section-navigator');await navigator.click();const list=page.getByRole('listbox',{name:'设置分类',exact:true});const options=await list.getByRole('option').allTextContents();result.settingsOptions=options;
        const appearance=list.getByRole('option',{name:'通用设置',exact:true});await appearance.click();
        const trigger=page.getByRole('button',{name:'表面颜色',exact:true});await trigger.click();const dialog=page.getByRole('dialog',{name:'表面颜色面板',exact:true});await dialog.waitFor();await page.keyboard.press('Escape');assert.equal(await dialog.count(),0);assert(await trigger.evaluate(n=>document.activeElement===n));
        await trigger.click();await dialog.waitFor();await navigator.click();assert.equal(await dialog.count(),0);await page.keyboard.press('Escape');return{escapeRestoresFocus:true,outsideCloses:true};
      });
    }
    console.log(JSON.stringify(result));
  }finally{await save(`remaining-${mode}.json`,result);await instance.close();}
}
