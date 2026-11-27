import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

export async function attachConnection({cdp}) {
  const prototype=await cdp.send('Runtime.evaluate',{expression:'Function.prototype'});
  const objects=await cdp.send('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId});
  const found=await cdp.send('Runtime.callFunctionOn',{objectId:objects.objects.objectId,functionDeclaration:`function(){let count=0;for(const candidate of this){if(typeof candidate!=="function")continue;if(typeof candidate.prototype?.upsertOwner==="function"&&typeof candidate.prototype?.appendEvents==="function")window.acceptanceArchivePrototype=candidate.prototype;if(typeof candidate.getState!=="function"||typeof candidate.setState!=="function"||typeof candidate.subscribe!=="function"||typeof candidate.getInitialState!=="function")continue;const state=candidate.getState();if(typeof state?.setLiveScrollDirection==="function")window.acceptanceGeneral=candidate;if(Array.isArray(state?.events)&&state?.sessions&&typeof state.connect==="function"){window.acceptanceConnection=candidate;count++;}}return count;}`,returnByValue:true});
  await cdp.send('Runtime.releaseObject',{objectId:objects.objects.objectId});
  await cdp.send('Runtime.releaseObject',{objectId:prototype.result.objectId});
  assert(!found.exceptionDetails,found.exceptionDetails?.exception?.description);
  assert.equal(found.result.value,1,'找到实际现场事件存储，仅用于回放验收数据');
}

async function seedArchive({page,cdp},mode) {
  const prototype=await cdp.send('Runtime.evaluate',{expression:'window.acceptanceArchivePrototype'});
  assert(prototype.result.objectId,'实际档案仓库已初始化');
  const instances=await cdp.send('Runtime.queryObjects',{prototypeObjectId:prototype.result.objectId});
  const selected=await cdp.send('Runtime.callFunctionOn',{objectId:instances.objects.objectId,functionDeclaration:'function(){window.acceptanceArchive=this[0];return this.length;}',returnByValue:true});
  assert(selected.result.value>0);
  await cdp.send('Runtime.releaseObject',{objectId:instances.objects.objectId});
  await page.evaluate(async mode=>{
    const repo=window.acceptanceArchive,store=window.acceptanceConnection,state=store.getState();
    const now=Date.now(),sessionId=`function-check-${mode}-${now}`,ownerId='function-check-owner';
    await repo.upsertOwner({ownerId,roomId:545068,name:'现场功能验收'});
    await repo.upsertSession({sessionId,ownerId,roomId:545068,title:'现场功能验收',startedAt:now,status:'active',quality:'in-progress',recordingStatus:'recording'});
    await repo.appendEvents(state.events.map((event,index)=>({eventKey:`${sessionId}:archive-event:${event.dedupe??event.id}`,sessionId,roomId:event.roomId,ordinal:index,eventTs:event.ts,primaryCategory:['danmu','gift','superchat','guard'][event.msgType]??'interact',userUid:event.user?.uid,userName:event.user?.uname,searchText:event.text??'',payload:event})));
    const archive={archiveId:sessionId,sessionId,ownerId,roomId:545068,title:'现场功能验收',startedAt:now,endedAt:null,status:'active',quality:'in-progress',recordingStatus:'recording',identityEvidence:'unavailable',sourceLiveStartedAt:null,nextOrdinal:state.events.length,paidTotal:0,paidComboAmounts:{},finalizedPaidCombos:{},sawLiveStart:false,sawLiveEnd:false,qualityReasons:[]};
    store.setState({sessions:{...state.sessions,[545068]:{...state.sessions[545068],archive}}});
    window.acceptanceSessionId=sessionId;
  },mode);
}

async function interceptExternalTargets({page,cdp}) {
  await cdp.send('Debugger.enable');
  const target=await cdp.send('Runtime.evaluate',{expression:'window.__TAURI_INTERNALS__.invoke'});
  await cdp.send('Debugger.setBreakpointOnFunctionCall',{objectId:target.result.objectId,condition:"(cmd === 'plugin:opener|open_url' || (cmd === 'plugin:app|identifier' && payload.__liveAcceptanceProbe === true)) && (window.acceptanceOpened.push(payload), cmd = 'plugin:app|identifier', payload = {}, false)"});
  const intercepted=await page.evaluate(async()=>{await window.__TAURI_INTERNALS__.invoke('plugin:app|identifier',{__liveAcceptanceProbe:true});const found=window.acceptanceOpened.some(item=>item.__liveAcceptanceProbe);window.acceptanceOpened=[];return found;});
  await cdp.send('Runtime.releaseObject',{objectId:target.result.objectId});
  return intercepted;
}

export async function validateLiveFunctions({launch,save,pause,output}) {
  const instance=await launch(),{page}=instance;
  const mode=process.env.LIVE_FUNCTION_MODE||'shared';
  const result={mode,errors:[],checks:[]};
  result.errorDetails=[];page.on('pageerror',error=>{result.errors.push(error.message);if(result.errorDetails.length<5)result.errorDetails.push(error.stack);});
  try {
    await page.waitForFunction(()=>window.laplaceWorkbench && window.laplaceWorkbench.phase()!=='restoring');
    await attachConnection(instance);
    await page.evaluate(()=>window.acceptanceGeneral.getState().setLiveScrollDirection('bottom'));
    await page.evaluate(mode=>window.laplaceWorkbench.prepare(1000,mode),mode);
    const collapse=page.getByRole('button',{name:'收起功能面板',exact:true});if(await collapse.isVisible())await collapse.click();
    await page.getByRole('radio',{name:'布局：多区',exact:true}).click();await pause(1200);
    const hosts=page.locator(mode==='shared'?'[data-laplace-shared-feed]':'[data-blc-shared-feed]');
    assert.equal(await hosts.count(),5);
    const area=hosts.first().locator('.event-area').first();
    const rows=area.locator('.event-row-slot[data-index]');
    const row=rows.last();
    await row.hover({position:{x:4,y:4}});
    const id=await row.getAttribute('data-event-id');
    const target=area.locator(`.event-row-slot[data-index][data-event-id="${id}"]`);
    result.target=await page.evaluate(id=>{const e=window.acceptanceConnection.getState().events.find(e=>e.id===id);return{id:e.id,uid:e.user.uid,uname:e.user.uname,text:e.text};},id);
    result.instrumentation=await page.evaluate(()=>{
      document.addEventListener('contextmenu',event=>event.preventDefault());
      window.acceptanceClipboard=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.acceptanceClipboard.push(value);}}});
      const internals=window.__TAURI_INTERNALS__,invoke=internals.invoke;window.acceptanceOpened=[];
      const wrapped=(command,args,...rest)=>{if(command==='plugin:opener|open_url'){window.acceptanceOpened.push(args);return Promise.resolve();}return invoke(command,args,...rest);};
      const descriptor=Object.getOwnPropertyDescriptor(internals,'invoke');
      if(descriptor.configurable)Object.defineProperty(internals,'invoke',{...descriptor,value:wrapped});else if(descriptor.writable)internals.invoke=wrapped;
      return{invoke:{writable:descriptor.writable,configurable:descriptor.configurable,intercepted:internals.invoke===wrapped,source:invoke.toString()},ipc:window.ipc?Object.getOwnPropertyDescriptor(window.ipc,'postMessage'):null};
    });
    result.instrumentation.invoke.intercepted=await interceptExternalTargets(instance);
    delete result.instrumentation.invoke.source;
    if(process.env.LIVE_FUNCTION_INSPECT==='1'){console.log(JSON.stringify(result.instrumentation));return;}
    const close=async()=>{await page.keyboard.press('Escape');await page.getByLabel('搜索现场事件内容',{exact:true}).click();await pause(100);};
    const open=async()=>{await target.hover({position:{x:4,y:4}});await target.getByRole('button',{name:'打开事件菜单',exact:true}).click();await page.getByRole('menu').last().waitFor();};
    const check=async(name,run)=>{
      if(process.env.LIVE_FUNCTION_CHECKS && !process.env.LIVE_FUNCTION_CHECKS.split(',').includes(name))return;
      try{const data=await run();result.checks.push({name,passed:true,...(data?{data}:{})});}
      catch(error){result.checks.push({name,passed:false,error:error.message});await page.screenshot({path:fileURLToPath(new URL(`live-${mode}-${result.checks.length}.png`,output))}).catch(()=>{});}
      finally{await close();await save(`live-functions-${mode}-progress.json`,result);console.log(JSON.stringify({mode,check:name,passed:result.checks.at(-1).passed}));}
    };
    await check('旧iframe右键菜单对照',async()=>{
      await page.evaluate(()=>{window.acceptanceContextTrace=[];window.addEventListener('message',event=>{if(event.data?.type==='context-menu'||String(event.data?.command??'').includes('context'))window.acceptanceContextTrace.push(event.data);});window.laplaceWorkbench.reference(true);});await pause(1800);
      const frame=await(await page.locator('iframe').first().elementHandle()).contentFrame();
      const sourceRow=frame.locator(mode==='shared'?'.event[data-event-id]':'[data-compatible-event-id]').last();await sourceRow.click({button:'right',position:{x:4,y:4}});await pause(500);
      result.sourceContext={frame:frame.url(),row:await sourceRow.getAttribute(mode==='shared'?'data-event-id':'data-compatible-event-id'),messages:await page.evaluate(()=>window.acceptanceContextTrace),menus:await page.locator('[role=menu]').count()};
      const opened=await page.getByRole('menu').count();if(!opened){await page.evaluate(()=>window.laplaceWorkbench.reference(false));await pause(700);}assert(opened,'旧iframe路径支持右键打开软件菜单');
      const menu=await page.getByRole('menu').last().innerText();await close();await page.evaluate(()=>window.laplaceWorkbench.reference(false));await pause(700);return{menu};
    });
    await check('右键打开软件菜单',async()=>{
      await target.click({button:'right',position:{x:4,y:4}});await pause(250);
      const menu=page.getByRole('menu');assert.equal(await menu.count(),1,'右键应只打开当前事件的软件菜单');
      const rect=await menu.boundingBox(),bounds=await area.boundingBox();
      assert(rect.x>=bounds.x && rect.y>=bounds.y && rect.x+rect.width<=bounds.x+bounds.width+1 && rect.y+rect.height<=bounds.y+bounds.height+1,'右键菜单位于当前分区内');
      await page.getByRole('menuitem',{name:'复制内容',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.acceptanceClipboard.at(-1)),result.target.text);
    });
    await check('菜单按钮与复制内容',async()=>{await open();await page.getByRole('menuitem',{name:'复制内容',exact:true}).click();await pause(150);assert.equal(await page.evaluate(()=>window.acceptanceClipboard.at(-1)),result.target.text);});
    const keyboardMenu=async row=>{
      const trigger=row.getByRole('button',{name:'打开事件菜单',exact:true});await trigger.focus();await trigger.press('Enter');await pause(150);
      const items=page.getByRole('menu').locator('[role="menuitem"]:not(:disabled)');
      const focusIndex=()=>page.getByRole('menu').evaluate(menu=>[...menu.querySelectorAll('[role="menuitem"]:not(:disabled)')].indexOf(document.activeElement));
      assert.equal(await focusIndex(),0,'打开菜单后应聚焦首个可用菜单项');
      await page.keyboard.press('ArrowDown');assert.equal(await focusIndex(),1,'下移到下一菜单项');
      await page.keyboard.press('ArrowUp');assert.equal(await focusIndex(),0,'上移到首个菜单项');
      await page.keyboard.press('End');assert.equal(await focusIndex(),await items.count()-1,'End 聚焦最后菜单项');
      await page.keyboard.press('Home');assert.equal(await focusIndex(),0,'Home 聚焦首个菜单项');
      await page.keyboard.press('Escape');assert.equal(await page.getByRole('menu').count(),0);
      assert(await trigger.evaluate(node=>node.getRootNode().activeElement===node),'关闭后焦点返回同一触发按钮');
    };
    await check('菜单键盘焦点',()=>keyboardMenu(target));
    if(mode!=='shared')await check('原生回退区菜单键盘焦点',()=>keyboardMenu(hosts.nth(1).locator('.event-row-slot[data-index]').last()));
    await check('标记与取消标记',async()=>{
      await open();const clear=page.getByRole('menuitem',{name:'取消标记',exact:true});if(await clear.count())await clear.click();else await close();
      await open();await page.getByRole('menuitem',{name:'标记事件',exact:true}).click();await pause(200);
      assert(await hosts.first().getByRole('button',{name:'跳转到标记',exact:true}).count());
      await open();await page.getByRole('menuitem',{name:'取消标记',exact:true}).click();
    });
    await check('用户筛选与上下文定位',async()=>{
      await open();await page.getByRole('menuitem',{name:'筛选该用户',exact:true}).click();await pause(500);
      assert(await page.getByRole('button',{name:'退出筛选',exact:true}).count());
      const visibleIds=await area.locator('.event-row-slot[data-index]').evaluateAll(all=>all.map(e=>e.dataset.eventId));
      const users=await page.evaluate(ids=>window.acceptanceConnection.getState().events.filter(e=>ids.includes(e.id)).map(e=>e.user?.uid),visibleIds);assert(users.length>0 && users.every(uid=>uid===result.target.uid));
      await open();await page.getByRole('menuitem',{name:'查看上下文',exact:true}).click();await pause(700);
      assert.equal(await page.getByRole('button',{name:'退出筛选',exact:true}).count(),0);
      assert(await target.locator('.event-row-located-indicator').count());
    });
    await check('昵称保存、呈现与删除',async()=>{
      const exit=page.getByRole('button',{name:'退出筛选',exact:true});if(await exit.count())await exit.click();
      await open();const add=page.getByRole('menuitem',{name:/^(添加|更改)昵称$/});await add.click();
      const dialog=page.getByRole('dialog',{name:/^(添加|更改)昵称$/});await dialog.getByRole('textbox',{name:'输入昵称',exact:true}).fill('功能验收昵称');await dialog.getByRole('button',{name:'保存',exact:true}).click();await pause(350);
      assert.match(await target.innerText(),/功能验收昵称/);
      await open();await page.getByRole('menuitem',{name:'更改昵称',exact:true}).click();await page.getByRole('dialog',{name:'更改昵称',exact:true}).getByRole('button',{name:'删除昵称',exact:true}).click();await pause(200);assert(!(await target.innerText()).includes('功能验收昵称'));
    });
    await check('用户主页目标',async()=>{assert(result.instrumentation.invoke.intercepted,'先确保外部打开调用可被截获');await open();await page.getByRole('menuitem',{name:'打开用户主页',exact:true}).click();await pause(150);const urls=await page.evaluate(()=>window.acceptanceOpened);assert(urls.some(args=>args.url===`https://space.bilibili.com/${result.target.uid}`));return{urls};});
    await check('收藏实际入库与取消',async()=>{
      await seedArchive(instance,mode);await pause(300);await open();await page.getByRole('menuitem',{name:'收藏事件',exact:true}).click();await pause(650);
      const stored=await page.evaluate(async id=>{const page=await window.acceptanceArchive.queryFavorites({limit:100});return JSON.stringify(page).includes(`${window.acceptanceSessionId}:archive-event:${id}`);},id);assert(stored,'收藏应实际保存到隔离数据库');
      await open();await page.getByRole('menuitem',{name:'取消收藏',exact:true}).click();await pause(400);
      const removed=await page.evaluate(async id=>{const page=await window.acceptanceArchive.queryFavorites({limit:100});return !JSON.stringify(page).includes(`${window.acceptanceSessionId}:archive-event:${id}`);},id);assert(removed);
    });
    await check('点击用户名筛选',async()=>{
      await target.locator('#author-name,.username-text,.username').first().click();await pause(400);
      assert(await page.getByRole('button',{name:'退出筛选',exact:true}).count());await page.getByRole('button',{name:'退出筛选',exact:true}).click();await pause(400);
    });
    await check('头像预览浮层',async()=>{
      await open();await page.getByRole('menu').last().getByRole('button',{name:/头像预览$/}).click();await pause(250);
      const preview=page.getByRole('dialog',{name:/头像预览$/});assert(await preview.isVisible());
      const box=await preview.boundingBox();assert(box && box.width>0 && box.height>0);
      await page.keyboard.press('Escape');
    });
    if(mode!=='shared')await check('原生回退区菜单与收藏',async()=>{
      if(!await page.evaluate(()=>Boolean(window.acceptanceSessionId)))await seedArchive(instance,mode);
      const nativeArea=hosts.nth(1).locator('.event-area').first(),nativeRow=nativeArea.locator('.event-row-slot[data-index]').last();
      const nativeId=await nativeRow.getAttribute('data-event-id');
      const nativeOpen=async()=>{await nativeRow.hover({position:{x:4,y:4}});await nativeRow.getByRole('button',{name:'打开事件菜单',exact:true}).click();};
      await nativeOpen();await page.getByRole('menuitem',{name:'复制内容',exact:true}).click();
      const expected=await page.evaluate(id=>window.acceptanceConnection.getState().events.find(e=>e.id===id).text,nativeId);assert.equal(await page.evaluate(()=>window.acceptanceClipboard.at(-1)),expected);
      await nativeOpen();await page.getByRole('menuitem',{name:'收藏事件',exact:true}).click();await pause(500);
      assert(await page.evaluate(async id=>JSON.stringify(await window.acceptanceArchive.queryFavorites({limit:100})).includes(`${window.acceptanceSessionId}:archive-event:${id}`),nativeId));
      await nativeOpen();await page.getByRole('menuitem',{name:'取消收藏',exact:true}).click();
    });
    const replay=await page.evaluate(mode=>{
      const store=window.acceptanceConnection,state=store.getState();
      const template=state.events.find(e=>e.msgType===0),base=structuredClone(template),now=Date.now();
      const make=(suffix,text)=>{const e=structuredClone(base);e.id=`function-${mode}-${suffix}`;delete e.reactKey;delete e.dedupe;e.ts=now;e.text=text;e.user={uid:'987654321',uname:'功能验收用户',avatar:'/media/noface.gif'};e.laplace.event={...e.laplace.event,id:e.id,type:'message',uid:987654321,username:e.user.uname,avatar:e.user.avatar,message:text,timestamp:now,timestampNormalized:now};return e;};
      const text=make('text',`功能正文 ${mode} https://www.bilibili.com/video/BV17x411w7KC`);
      const sc=make('sc','功能SC');sc.msgType=2;sc.sc={price:30,message:'功能SC'};sc.laplace.event={...sc.laplace.event,type:'superchat',price:30,priceNormalized:30,message:'功能SC'};
      const gift=make('gift','功能礼物');gift.msgType=1;gift.gift={id:1,name:'功能礼物',count:1,price:30000,total:30000,totalRmb:30,priceRmb:30,coinType:'gold',icon:'/laplace/gifts/gift-fallback.png'};gift.laplace.event={...gift.laplace.event,type:'gift',giftId:1,giftName:'功能礼物',giftAmount:1,price:30000,priceNormalized:30};
      const events=[...state.events,text,sc,gift];store.setState({events,listCount:events.length,sessions:{...state.sessions,[545068]:{...state.sessions[545068],events,listCount:events.length}}});
      window.acceptancePatch=(id,patch)=>{const state=store.getState(),events=state.events.map(e=>e.id===id?{...e,...patch}:e);store.setState({events,sessions:{...state.sessions,[545068]:{...state.sessions[545068],events}}});};
      return{text:text.id,sc:sc.id,gift:gift.id};
    },mode);
    await pause(500);await area.evaluate(area=>{area.scrollTop=area.scrollHeight;});await pause(500);
    const textRow=area.locator(`.event-row-slot[data-index][data-event-id="${replay.text}"]`);
    await check('视频链接目标',async()=>{
      assert(result.instrumentation.invoke.intercepted,'先确保外部打开调用可被截获');
      const link=textRow.locator('a[href*="bilibili.com/video/"]').first();assert(await link.count());await link.click();await pause(150);
      const urls=await page.evaluate(()=>window.acceptanceOpened);assert(urls.some(args=>args.url.includes('BV17x411w7KC')));
    });
    await check('合并弹幕更新',async()=>{await page.evaluate(id=>window.acceptancePatch(id,{danmuRepeatCount:3}),replay.text);await pause(400);assert.match(await textRow.innerText(),/×3/);});
    await check('弹幕撤回更新',async()=>{await page.evaluate(id=>window.acceptancePatch(id,{danmuDeleted:true}),replay.text);await pause(400);assert.match(await textRow.innerText(),/已撤回/);});
    await check('SC删除更新',async()=>{
      const scArea=hosts.nth(3).locator('.event-area').first();await scArea.evaluate(area=>{area.scrollTop=area.scrollHeight;});await pause(300);
      const before=await scArea.locator(`.event-row-slot[data-index][data-event-id="${replay.sc}"]`).count();assert(before>0);
      await page.evaluate(id=>window.acceptancePatch(id,{scDeleted:true}),replay.sc);await pause(450);
      if(mode==='shared')assert(await scArea.locator(`.event-row-slot[data-index][data-event-id="${replay.sc}"] .deleted .deleted-badge`).count(),'LAPLACE保留已删除SC并显示删除标记');
      else assert.equal(await scArea.locator(`.event-row-slot[data-index][data-event-id="${replay.sc}"]`).count(),0);
    });
    await check('历史阅读未读与回到最新',async()=>{
      await area.hover();await page.mouse.wheel(0,-800);await pause(400);
      const position=await area.evaluate(area=>area.scrollTop);
      await page.evaluate(()=>window.laplaceWorkbench.append(100));await pause(450);
      assert(Math.abs((await area.evaluate(area=>area.scrollTop))-position)<1,'追加时不抢夺阅读位置');
      const latest=hosts.first().getByRole('button',{name:'回到最新消息',exact:true});assert(await latest.count());await latest.click();await pause(450);
      assert(await area.evaluate(area=>Math.abs(area.scrollHeight-area.clientHeight-area.scrollTop)<3));
    });
    await check('事件显示开关',async()=>{
      const toggle=page.locator('[data-scene-toolbar]').getByRole('button',{name:'礼物',exact:true});await toggle.click();await pause(250);assert.equal(await hosts.count(),4);await toggle.click();await pause(350);assert.equal(await hosts.count(),5);
    });
    await check('头像与用户名配置开关',async()=>{
      if(mode==='shared'){await page.evaluate(()=>window.laplaceWorkbench.applyTheme('blank'));await pause(450);}
      await page.getByLabel('搜索现场事件内容',{exact:true}).fill('功能正文');await pause(450);
      const avatars=textRow.locator('#author-photo img,#author-image,img.avatar'),names=textRow.locator('#author-name,.username-text');
      const visible=async locator=>(await Promise.all((await locator.all()).map(item=>item.isVisible()))).some(Boolean);
      assert(await visible(avatars));assert(await visible(names));
      const themeId=mode==='shared'?'isolation-laplace-blank':`isolation-${mode}-default`;
      const original=await page.evaluate(themeId=>window.__TAURI_INTERNALS__.invoke('read_theme_document',{themeId}),themeId);
      try {
        await page.evaluate(async({document,mode})=>{document.revision++;document.settings={...document.settings,showAvatar:false,showUsername:false};await window.__TAURI_INTERNALS__.invoke('write_theme_document',{document});if(mode==='shared')await window.laplaceWorkbench.applyTheme('blank');else await window.laplaceWorkbench.applyBlcTheme(mode,'default');},{document:structuredClone(original),mode});await pause(500);
        assert(!(await visible(avatars)),'头像配置实际隐藏头像');assert(!(await visible(names)),'用户名配置实际隐藏用户名');
      } finally {
        await page.evaluate(async({document,mode})=>{const current=await window.__TAURI_INTERNALS__.invoke('read_theme_document',{themeId:document.themeId});document.revision=current.revision+1;await window.__TAURI_INTERNALS__.invoke('write_theme_document',{document});if(mode==='shared')await window.laplaceWorkbench.applyTheme('blank');else await window.laplaceWorkbench.applyBlcTheme(mode,'default');},{document:original,mode});
        await page.getByLabel('搜索现场事件内容',{exact:true}).fill('');await pause(350);
      }
    });
    if(process.env.LIVE_FUNCTION_EFFECT==='1')await check('礼物特效实际播放',async()=>{
      const sample=JSON.parse(await readFile(new URL('../.superpowers/live-gift-effect-sample.json',import.meta.url),'utf8').then(text=>text.replace(/^\uFEFF/,'')));
      const resource=await page.evaluate(async ({giftId,effectId})=>window.laplaceWorkbench.prepareGiftEffect(giftId,effectId),{giftId:sample.bind_gift_ids[0],effectId:sample.id});
      await pause(700);
      await page.evaluate(()=>{
        const evidence=window.acceptanceVap={videos:[],events:[],draws:0,coloredFrames:0};
        const create=Document.prototype.createElement;
        Document.prototype.createElement=function(...args){const element=create.apply(this,args);if(String(args[0]).toLowerCase()==='video'){const id=evidence.videos.push(element)-1;for(const type of ['loadeddata','playing','ended','error'])element.addEventListener(type,()=>evidence.events.push({id,type,time:element.currentTime}));}return element;};
        for(const prototype of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype]){const draw=prototype.drawArrays;prototype.drawArrays=function(...args){const result=draw.apply(this,args);if(this.canvas.closest('.gift-effect-overlay')){evidence.draws++;if(evidence.draws%15===0){const pixels=new Uint8Array(this.drawingBufferWidth*this.drawingBufferHeight*4);this.readPixels(0,0,this.drawingBufferWidth,this.drawingBufferHeight,this.RGBA,this.UNSIGNED_BYTE,pixels);if(pixels.some((value,index)=>index%4!==3&&value>8))evidence.coloredFrames++;}}return result;};}
      });
      const giftRow=page.locator(`.event-row-slot[data-index][data-event-id="${resource.eventId}"]`);
      await giftRow.hover({position:{x:4,y:4}});await giftRow.getByRole('button',{name:'打开事件菜单',exact:true}).click();
      await page.getByRole('menuitem',{name:'播放礼物特效',exact:true}).click();
      await page.waitForFunction(()=>window.acceptanceVap.coloredFrames>0 && window.acceptanceVap.videos.some(v=>!v.paused&&v.currentTime>.15),{},{timeout:30000});
      await page.screenshot({path:fileURLToPath(new URL(`live-${mode}-gift-playing.png`,output))});
      if(mode==='shared'){
        const icon=giftRow.locator('.gift-image-wrap[role="button"]:visible').first();await icon.focus();await icon.press('Enter');
      }else{
        await giftRow.hover({position:{x:4,y:4}});await giftRow.getByRole('button',{name:'打开事件菜单',exact:true}).click();await page.getByRole('menuitem',{name:'播放礼物特效',exact:true}).click();
      }
      await page.waitForFunction(()=>window.acceptanceVap.events.filter(e=>e.type==='ended').length===2&&!document.querySelector('.gift-effect-player-host'),{},{timeout:30000});
      const evidence=await page.evaluate(()=>({draws:window.acceptanceVap.draws,coloredFrames:window.acceptanceVap.coloredFrames,events:window.acceptanceVap.events,videos:window.acceptanceVap.videos.map(v=>({src:v.src,time:v.currentTime,ended:v.ended,connected:v.isConnected})),remainingHosts:document.querySelectorAll('.gift-effect-player-host').length}));
      assert(!evidence.events.some(e=>e.type==='error'));assert.equal(evidence.videos.length,2);assert(evidence.videos.every(v=>v.ended&&!v.connected));
      result.effectPlayback={status:'passed',resource,...evidence};return result.effectPlayback;
    });
    await check('反向排列与最新事件',async()=>{
      await page.getByLabel('搜索现场事件内容',{exact:true}).fill('');await pause(300);
      const original=await page.evaluate(()=>window.acceptanceGeneral.getState().liveScrollDirection);
      try {
        const expected=await page.evaluate(()=>window.acceptanceConnection.getState().events.filter(e=>e.msgType===0).at(-1).id);
        await page.evaluate(()=>window.acceptanceGeneral.getState().setLiveScrollDirection('top'));await pause(500);
        await area.hover();await page.mouse.wheel(0,-100000);await pause(500);
        assert.equal(await area.locator('.event-row-slot[data-index="0"]').getAttribute('data-event-id'),expected);
      } finally {await page.evaluate(original=>window.acceptanceGeneral.getState().setLiveScrollDirection(original),original);await pause(350);}
    });
    result.replay=replay;
    console.log(JSON.stringify(result));
  } catch(error){result.failure=error.stack;throw error;}
  finally{result.pageUrl=page.url();await save(`live-functions-${mode}.json`,result);await instance.close();}
}
