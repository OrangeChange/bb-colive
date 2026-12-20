import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
let onSessionChange,store,session,api,desktop,listeners,storage;
let diagnosticRecords=[],managementUpdates=[];
class AreaTransportError extends Error {}
function load(path,ports={}){
 const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const module={exports:{}};
 new Function('require','module','exports',code)(id=>ports[id]??(id==='../diagnostics/operationDiagnostics'?{recordOperation(...args){diagnosticRecords.push(args)}}:require(id)),module,module.exports);
 return module.exports;
}
const room={roomId:645306,uid:'1',name:'owner',title:'title',areaId:376,coverUrl:'',announcement:'',liveStatus:0};
const replay={id:'7',liveKey:'key',roomId:645306,title:'title',startTime:1,endTime:2,duration:1,coverUrl:'',canDownload:true,canPublish:true};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};};
function setup(){
 diagnosticRecords=[];managementUpdates=[];
 session={mid:'1',cookie:'cookie'};listeners=new Map();
 api={withDiagnostics:()=>api,getRoom:async()=>({...room}),startLive:async()=>({server:'rtmp://live/',key:'private'}),stopLive:async()=>{},getReplays:async()=>({items:[replay],page:1,total:1,canPublish:true}),prepareReplayDownload:async()=>({status:'ready',url:'https://example.test/video'})};
 desktop={getRunningLaunchItems:async()=>[],launchItem:async()=>{},obsConnect:async()=>({}),obsDisconnect:async()=>{},getObsLocalCollections:async()=>[],obsRequest:async type=>({GetVersion:{obsVersion:'32'},GetProfileList:{profiles:['p'],currentProfileName:'p'},GetSceneCollectionList:{sceneCollections:['c'],currentSceneCollectionName:'c'},GetSceneList:{scenes:[],currentProgramSceneName:'s'},GetStreamStatus:{outputActive:false},GetRecordStatus:{outputActive:false},GetStats:{},GetStreamServiceSettings:{streamServiceType:'rtmp_custom',streamServiceSettings:{server:'old',key:'old',use_auth:false}}}[type]||{}),downloadReplayFile:async()=>({bytes:5}),cancelReplayDownload:async()=>{}};
 globalThis.__lc={get session(){return session},createApi:()=>api,desktop,save:async()=>'/tmp/replay.mp4',listen:async(_event,fn)=>{listeners.set('progress',fn);return()=>listeners.delete('progress')}};
}
function mountStore(){
 const flow=load('src/liveControl/flow.ts');
 const messages=load('src/liveControl/controllerMessages.ts',{'../i18n':{uiText:(key,params)=>key+' '+JSON.stringify(params||{})}});
 ({useLiveControlStore:store}=load('src/liveControl/controller.ts',{
  '../archive/replaySync.ts':{syncReplayMetadata:(account,page)=>managementUpdates.push(['replay',account.mid,page.items.length])},
  '../obs/sharedRoomConnection.ts':{roomSessions:{refreshRoom:id=>managementUpdates.push(['refresh',id])}},
  '../diagnostics/featureDiagnostics':{getChangedSettingPaths:(a,b)=>Object.keys(b).filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]))},'../stores/session':{useSession:{getState:()=>({session}),subscribe:fn=>{onSessionChange=fn}}},'./api':{AreaTransportError,createLiveControlApi:(...args)=>globalThis.__lc.createApi(...args)},'./desktop':desktop,'./flow':flow,'./controllerMessages':messages,'./userManagementState':{useManagementStatuses:{getState:()=>({users:{}})},recordManagementChange(...args){managementUpdates.push(['change',...args])},syncManagementPage(...args){managementUpdates.push(['page',...args])},setRoomGlobalMute(...args){managementUpdates.push(['global',...args])}},
  '@tauri-apps/plugin-dialog':{save:(...args)=>globalThis.__lc.save(...args)},'@tauri-apps/api/path':{downloadDir:async()=>'/tmp',join:async(...parts)=>parts.join('/')},'@tauri-apps/api/event':{listen:(...args)=>globalThis.__lc.listen(...args)},
 }));
}
test.beforeEach(()=>{setup();storage=new Map();globalThis.window={localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}};mountStore();});
test.after(()=>{delete globalThis.__lc;delete globalThis.window;});
test('开播请求期间取消，成功后仍保留直播状态与原账号停止能力',async()=>{
 const sent=deferred(),result=deferred();let reads=0,stopped=0;
 api.getRoom=async()=>{if(++reads>1)throw Error('refresh unavailable');return {...room}};
 api.startLive=async()=>{sent.resolve();return result.promise};api.stopLive=async()=>{stopped++;};
 const run=store.getState().startBroadcast();await sent.promise;store.getState().cancelRun();result.resolve({server:'rtmp://live/',key:'private'});await run;
 assert.equal(store.getState().room.liveStatus,1);assert.equal(store.getState().run.status,'cancelled');assert.ok(store.getState().notice);
 session={mid:'2',cookie:'other'};api.getRoom=async()=>({...room,liveStatus:0});assert.equal(await store.getState().stopAll(),false);assert.equal(stopped,0);session={mid:'1',cookie:'cookie'};assert.equal(await store.getState().stopAll(),true);assert.equal(stopped,1);
});
test('回放准备和投稿复用刷新列表时的账号API',async()=>{
 const original=api;await store.getState().refreshReplays();assert.deepEqual(managementUpdates.at(-1),['replay','1',1]);globalThis.__lc.createApi=()=>{throw Error('must keep fetched replay API')};
 let prepared=0;original.prepareReplayDownload=async()=>{prepared++;return {status:'ready',url:'https://example.test/video'}};
 assert.equal(await store.getState().downloadReplay(replay),true,store.getState().error);assert.equal(prepared,1);
});
test('注册下载进度期间取消，不启动原生下载',async()=>{
 await store.getState().refreshReplays();const started=deferred(),listener=deferred();globalThis.__lc.listen=async()=>{started.resolve();await listener.promise;return()=>{}};
 let downloads=0;desktop.downloadReplayFile=async()=>{downloads++;return {bytes:5}};
 const run=store.getState().downloadReplay(replay);await Promise.race([started.promise,run.then(()=>{throw Error('Download returned before listener: '+store.getState().error)})]);await store.getState().cancelDownload(replay.id);listener.resolve();await run;
 assert.equal(downloads,0);assert.equal(store.getState().downloads[replay.id].status,'cancelled');assert.equal(store.getState().error,'');
});

test('重启只恢复停止入口，不自动连接，原账号明确停止后清除记录',async()=>{
 let reads=0,stops=0,connects=0;
 api.getRoom=async()=>{if(++reads>1)throw Error('unconfirmed');return {...room}};
 api.startLive=async()=>{throw Error('response lost')};api.stopLive=async()=>{stops++;};desktop.obsConnect=async()=>{connects++;return {}};
 assert.equal(await store.getState().startRoom(),false);assert.equal(store.getState().roomStartUncertain,true);
 const record=JSON.parse(storage.get('bb-colive-live-control-binding'));assert.equal(record.mid,'1');assert.equal(record.roomId,645306);assert.equal('cookie' in record,false);
 mountStore();assert.equal(store.getState().roomStartUncertain,true);assert.equal(connects,0);assert.equal(stops,0);
 session={mid:'2',cookie:'other'};assert.equal(await store.getState().stopAll(),false);assert.equal(stops,0);
 session={mid:'1',cookie:'cookie'};api.getRoom=async()=>({...room,liveStatus:0});assert.equal(await store.getState().stopAll(),true);assert.equal(stops,1);assert.equal(storage.has('bb-colive-live-control-binding'),false);
});
test('OBS配置手动更换后停止输出，但不把旧服务写入新配置',async()=>{
 let live=false,profile='p',streaming=false,settings={streamServiceType:'rtmp_custom',streamServiceSettings:{server:'original',key:'old',use_auth:false}},writes=[];
 api.startLive=async()=>{live=true;return {server:'rtmp://live/',key:'private'}};api.getRoom=async()=>({...room,liveStatus:live?1:0});
 const fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>{if(type==='GetProfileList')return {profiles:['p','other'],currentProfileName:profile};if(type==='GetStreamStatus')return {outputActive:streaming};if(type==='GetStreamServiceSettings')return settings;if(type==='SetStreamServiceSettings'){writes.push(data);settings=data;return {}};if(type==='StartStream'){streaming=true;return {}};if(type==='StopStream'){streaming=false;return {}};return fallback(type,data);};
 assert.equal(await store.getState().connectObs(),true);assert.deepEqual(store.getState().obs.profiles,['p','other']);assert.equal(await store.getState().startRoom(),true);assert.equal(await store.getState().startObsStream(),true);
 profile='other';assert.equal(await store.getState().stopObsStream(),false);assert.equal(streaming,false);assert.equal(writes.length,1);assert.ok(storage.get('bb-colive-live-control-binding'));
 profile='p';assert.equal(await store.getState().stopObsStream(),true);assert.equal(writes.length,2);assert.equal(writes[1].streamServiceSettings.server,'original');
});
test('房间查询期间切换账号，不混合旧API与新mid建立绑定',async()=>{
 const pending=deferred(),started=deferred();let starts=0;
 api.getRoom=async()=>{started.resolve();return pending.promise};api.startLive=async()=>{starts++;return {server:'x',key:'x'}};
 const run=store.getState().startRoom();await started.promise;session={mid:'2',cookie:'other'};pending.resolve({...room});await run;
 assert.equal(starts,0);assert.equal(storage.has('bb-colive-live-control-binding'),false);
});
test('OBS内停推后再次开始，最终仍恢复首次原设置',async()=>{
 let live=false,streaming=false,settings={streamServiceType:'rtmp_custom',streamServiceSettings:{server:'original',key:'old',use_auth:false}};
 api.startLive=async()=>{live=true;return {server:'rtmp://live/',key:'private'}};api.getRoom=async()=>({...room,liveStatus:live?1:0});api.stopLive=async()=>{live=false;};
 const fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>{if(type==='GetStreamStatus')return {outputActive:streaming};if(type==='GetStreamServiceSettings')return settings;if(type==='SetStreamServiceSettings'){settings=data;return {}};if(type==='StartStream'){streaming=true;return {}};if(type==='StopStream'){streaming=false;return {}};return fallback(type,data);};
 await store.getState().connectObs();await store.getState().startRoom();assert.equal(await store.getState().startObsStream(),true);
 streaming=false;await store.getState().refreshObs();assert.equal(await store.getState().startObsStream(),true);assert.equal(await store.getState().stopAll(),true);
 assert.equal(settings.streamServiceSettings.server,'original');assert.equal(settings.streamServiceSettings.key,'old');
});
test('一键房间下播不停止未绑定OBS，包括仅开播房间的绑定',async()=>{
 let live=true,obsStops=0;api.getRoom=async()=>({...room,liveStatus:live?1:0});api.stopLive=async()=>{live=false;};api.startLive=async()=>{live=true;return {server:'x',key:'x'}};
 const fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>{if(type==='GetStreamStatus')return {outputActive:true};if(type==='StopStream'){obsStops++;return {}};return fallback(type,data);};
 await store.getState().connectObs();assert.equal(await store.getState().stopAll(),true);assert.equal(obsStops,0);
 await store.getState().startRoom();assert.equal(await store.getState().stopAll(),true);assert.equal(obsStops,0);
});
test('清单新启动OBS后等待连接就绪，不请求平台开播',async()=>{
 let connections=0,starts=0,live=false;
 desktop.launchItem=async item=>({status:'started',target:item.target});desktop.obsConnect=async()=>{if(++connections<3)throw Error('not ready');return {}};
 api.startLive=async()=>{starts++;live=true;return {server:'rtmp://live/',key:'private'}};api.getRoom=async()=>({...room,liveStatus:live?1:0});
 store.getState().setSettings({obs:{enabled:true,host:'127.0.0.1',port:4455,password:''}});store.getState().savePreset({id:'obs',name:'OBS',items:[{id:'obs-app',name:'OBS',target:'C:/Menu/OBS.lnk',resolvedPath:'C:/OBS/bin/64bit/obs64.exe',kind:'application',args:'',workingDirectory:'',delaySeconds:0,enabled:true}]});
 assert.equal(await store.getState().runPreset('launch'),true);assert.equal(connections,3);assert.equal(starts,0);
});
test('等待新OBS连接时可取消，不再连接或开播',async()=>{
 let connections=0,starts=0;const firstAttempt=deferred();
 desktop.launchItem=async item=>({status:'started',target:item.target});desktop.obsConnect=async()=>{connections++;firstAttempt.resolve();throw Error('not ready')};api.startLive=async()=>{starts++;return {server:'x',key:'x'}};
 store.getState().setSettings({obs:{enabled:true,host:'127.0.0.1',port:4455,password:''}});store.getState().savePreset({id:'obs',name:'OBS',items:[{id:'obs-app',name:'OBS',target:'C:/OBS/obs64.exe',kind:'application',args:'',workingDirectory:'',delaySeconds:0,enabled:true}]});
 const run=store.getState().runPreset('launch');await firstAttempt.promise;store.getState().cancelRun();await run;assert.equal(connections,1);assert.equal(starts,0);assert.equal(store.getState().run.status,'cancelled');
});
test('多段回放按基础名顺序下载，累计实际字节且不伪造总长度百分比',async()=>{
 await store.getState().refreshReplays();api.prepareReplayDownload=async()=>({status:'ready',urls:['https://example.test/1','https://example.test/2']});globalThis.__lc.save=async()=>'/tmp/My replay.mp4';
 const calls=[];desktop.downloadReplayFile=async(url,path,taskId)=>{calls.push({url,path,taskId});const n=calls.length;listeners.get('progress')({payload:{taskId,received:n===1?3:4,total:n===1?5:7,status:'downloading'}});const state=store.getState().downloads[replay.id];assert.equal(state.received,n===1?3:9);assert.equal(state.total,undefined);assert.equal(state.progress,undefined);assert.match(state.message,new RegExp('"index":'+n));listeners.get('progress')({payload:{taskId,received:n===1?5:7,total:n===1?5:7,status:'completed'}});assert.equal(store.getState().downloads[replay.id].status,'downloading');return {bytes:n===1?5:7};};
 assert.equal(await store.getState().downloadReplay(replay),true);assert.deepEqual(calls.map(c=>[c.url,c.path]),[['https://example.test/1','/tmp/My replay-01.mp4'],['https://example.test/2','/tmp/My replay-02.mp4']]);assert.notEqual(calls[0].taskId,calls[1].taskId);assert.equal(store.getState().downloads[replay.id].received,12);assert.equal(store.getState().downloads[replay.id].progress,100);
});
test('取消多段下载保留已完成段和当前部分字节，不启动后续段',async()=>{
 await store.getState().refreshReplays();api.prepareReplayDownload=async()=>({status:'ready',urls:['https://example.test/1','https://example.test/2','https://example.test/3']});
 const calls=[],cancelled=[];desktop.cancelReplayDownload=async id=>{cancelled.push(id)};desktop.downloadReplayFile=async(url,path,taskId)=>{calls.push({url,path,taskId});if(calls.length===1)return {bytes:5};listeners.get('progress')({payload:{taskId,received:4,total:20,status:'downloading'}});await store.getState().cancelDownload(replay.id);throw Error('cancelled by user');};
 assert.equal(await store.getState().downloadReplay(replay),false);assert.equal(calls.length,2);assert.deepEqual(cancelled,[calls[1].taskId]);assert.equal(store.getState().downloads[replay.id].status,'cancelled');assert.equal(store.getState().downloads[replay.id].received,9);assert.equal(store.getState().error,'');
});
for(const serviceType of ['rtmp_common','rtmp_custom'])test(`重启恢复${serviceType}空默认服务时清空密钥，OBS拒绝空对象也能恢复`,async()=>{
 const written={streamServiceType:'rtmp_custom',streamServiceSettings:{server:'rtmp://bili.example/live/',key:'bili-test-key',use_auth:false}};
 storage.set('bb-colive-live-control-binding',JSON.stringify({mid:'1',roomId:645306,obs:{enabled:true,host:'127.0.0.1',port:4455,password:''},profile:'p',original:{streamServiceType:serviceType,streamServiceSettings:{}},written}));
 let current=written;const writes=[],fallback=desktop.obsRequest;
 desktop.obsRequest=async(type,data)=>{if(type==='GetStreamServiceSettings')return current;if(type==='SetStreamServiceSettings'){if(!Object.keys(data.streamServiceSettings).length)throw Error('OBS403 streamServiceSettings must not be empty');writes.push(data);current=data;return {}};return fallback(type,data);};
 mountStore();assert.equal(await store.getState().stopAll(),true,store.getState().error);
 assert.deepEqual(writes,[{streamServiceType:serviceType,streamServiceSettings:{key:''}}]);assert.equal(current.streamServiceSettings.server,undefined);assert.equal(current.streamServiceSettings.key,'');assert.equal(storage.has('bb-colive-live-control-binding'),false);
});

test('统一保存资料并按账号记住成功标题，旧配置保留',async()=>{
 const calls=[];api.setRoomInfo=async patch=>calls.push(['room',patch]);api.setAnnouncement=async text=>calls.push(['announcement',text]);await store.getState().refreshRoom();const before=structuredClone(store.getState().settings.presets);
 assert.equal(await store.getState().saveRoomDetails({title:'新标题',areaId:1062,announcement:'新公告'}),true);assert.deepEqual(calls,[['room',{title:'新标题',areaId:1062}],['announcement','新公告']]);assert.deepEqual(managementUpdates,[['refresh',645306]]);assert.equal(store.getState().settings.titleHistory['1'][0],'新标题');assert.deepEqual(store.getState().settings.presets,before);
});
test('更换封面后刷新同房连接，保存被拒绝不刷新',async()=>{
 await store.getState().refreshRoom();
 api.setRoomInfo=async()=>{};
 assert.equal(await store.getState().saveCoverUrl("https://example.test/cover"),true);
 api.setRoomInfo=async()=>{throw Error("rejected")};
 assert.equal(await store.getState().saveCoverUrl("https://example.test/second"),false);
 assert.deepEqual(managementUpdates,[["refresh",645306]]);
});
test('回放下载失败留在所属项目，不在全局重复显示；取消清除旧百分比',async()=>{
 await store.getState().refreshReplays();desktop.downloadReplayFile=async()=>{throw Error('HTTP 403，请重试')};assert.equal(await store.getState().downloadReplay(replay),false);assert.equal(store.getState().error,'');assert.match(store.getState().downloads[replay.id].message,/403/);
 const pending=deferred();api.prepareReplayDownload=async()=>pending.promise;const task=store.getState().downloadReplay(replay);await new Promise(r=>setTimeout(r,0));await store.getState().cancelDownload(replay.id);pending.resolve({status:'pending',progress:99,message:'preparing'});await task;assert.equal(store.getState().downloads[replay.id].progress,undefined);assert.equal(store.getState().downloads[replay.id].message,undefined);
});

test('重试使用新的默认文件名，保留前次完整或部分文件',async()=>{
 await store.getState().refreshReplays();const paths=[];globalThis.__lc.save=async options=>{paths.push(options.defaultPath);return '/tmp/attempt-'+paths.length+'.mp4'};desktop.downloadReplayFile=async()=>{throw Error('interrupted')};await store.getState().downloadReplay(replay);await store.getState().downloadReplay(replay);assert.notEqual(paths[0],paths[1]);
});

test('启动失败继续并仅重试失败项',async()=>{const calls=[];let fail=true;desktop.launchItem=async item=>{calls.push(item.id);if(item.id==='b'&&fail)throw Error('missing');return {status:'started',target:item.target}};store.getState().savePreset({id:'p',name:'p',items:['a','b','c'].map(id=>({id,name:id,target:id+'.exe',kind:'application',args:'',enabled:true,delaySeconds:0,workingDirectory:''}))});await store.getState().runPreset('launch');assert.deepEqual(calls,['a','b','c']);assert.equal(store.getState().run.status,'partial');assert.equal(store.getState().run.steps[1].message,'missing');fail=false;await store.getState().retryFailedLaunch();assert.deepEqual(calls,['a','b','c','b']);assert.equal(store.getState().run.status,'completed')});
test('独立开播不启动软件',async()=>{let launches=0;desktop.launchItem=async()=>{launches++};await store.getState().startBroadcast();assert.equal(launches,0);assert.equal(store.getState().run.mode,'start-live')});
test('直播中目标不符只拒绝OBS步骤',async()=>{let launches=0;desktop.launchItem=async()=>{launches++};store.getState().setSettings({obs:{enabled:true,host:'localhost',port:4455,password:''}});await store.getState().connectObs();store.getState().savePreset({id:'p',name:'p',items:[{id:'a',name:'a',target:'a.exe',kind:'application',args:'',enabled:true,delaySeconds:0,workingDirectory:''}],obsProfile:'other'});assert.equal(await store.getState().runPreset('apply-live'),true);assert.equal(launches,1);assert.equal(store.getState().run.status,'partial');assert.equal(store.getState().run.steps.find(step=>step.id==='obs').status,'failed')});

test('直播和录制中允许同集合场景切换，不发开停播',async()=>{for(const output of ['stream','record']){const calls=[],fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>{calls.push(type);if(type==='GetStreamStatus')return {outputActive:output==='stream'};if(type==='GetRecordStatus')return {outputActive:output==='record'};if(type==='GetSceneList')return {scenes:[{sceneName:'chosen'}],currentProgramSceneName:'manual'};return fallback(type,data)};store.getState().setSettings({obs:{enabled:true,host:'localhost',port:4455,password:''}});await store.getState().connectObs();store.getState().savePreset({id:'p',name:'p',items:[],obsProfile:'p',obsCollection:'c',obsScene:'chosen',obsSceneCollection:'c'});assert.equal(await store.getState().runPreset('apply-live'),true);assert.ok(calls.includes('SetCurrentProgramScene'));assert.equal(calls.some(t=>['StartStream','StopStream','SetCurrentProfile','SetCurrentSceneCollection'].includes(t)),false);desktop.obsRequest=fallback}});
test('显式载入要求空闲且核对OBS实际目标',async()=>{let active=true;const calls=[],fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>{calls.push(type);if(type==='GetStreamStatus')return {outputActive:active};return fallback(type,data)};await store.getState().connectObs();assert.equal(await store.getState().loadObsTarget('other','other'),false);assert.equal(calls.includes('SetCurrentProfile'),false);active=false;assert.equal(await store.getState().loadObsTarget('other','other'),false);assert.ok(calls.includes('SetCurrentProfile'));assert.equal(store.getState().obs.profile,'p')});
test('OBS准备失败支持仅重试OBS，不重放成功软件',async()=>{let launches=0,fail=true;desktop.launchItem=async item=>{launches++;return {status:'started',target:item.target}};desktop.obsConnect=async()=>{if(fail)throw Error('offline')};store.getState().setSettings({obs:{enabled:true,host:'localhost',port:4455,password:''}});store.getState().savePreset({id:'p',name:'p',items:[{id:'a',name:'a',target:'a.exe',kind:'application',args:'',enabled:true,delaySeconds:0,workingDirectory:''}]});await store.getState().runPreset('launch');assert.equal(store.getState().run.status,'partial');assert.equal(store.getState().run.steps[1].message,'offline');fail=false;await store.getState().retryFailedLaunch();assert.equal(launches,1);assert.equal(store.getState().run.status,'completed')});
test('独立开播使用当前场景且OBS已推流时不发送平台开播',async()=>{let starts=0;api.startLive=async()=>{starts++;return {server:'x',key:'x'}};const calls=[],fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>{calls.push(type);if(type==='GetStreamStatus')return {outputActive:true};return fallback(type,data)};store.getState().setSettings({obs:{enabled:true,host:'localhost',port:4455,password:''}});await store.getState().connectObs();assert.equal(await store.getState().startBroadcast(),false);assert.equal(starts,0);assert.equal(calls.includes('SetCurrentProgramScene'),false)});

test('直播中连接不同只拒绝OBS步骤',async()=>{let launches=0;desktop.launchItem=async()=>{launches++};store.getState().setSettings({obs:{enabled:true,host:'old-obs',port:4455,password:''}});await store.getState().connectObs();store.getState().setSettings({obs:{enabled:true,host:'new-obs',port:4455,password:''}});store.getState().savePreset({id:'p',name:'p',items:[{id:'a',name:'a',target:'a.exe',kind:'application',args:'',enabled:true,delaySeconds:0,workingDirectory:''}],obsProfile:'p',obsCollection:'c'});assert.equal(await store.getState().runPreset('apply-live'),true);assert.equal(launches,1);assert.equal(store.getState().run.status,'partial');assert.equal(store.getState().run.steps.find(step=>step.id==='obs').status,'failed')});

test('批次等待显示秒数，取消后清除等待状态',async()=>{store.getState().savePreset({id:'wait',name:'wait',items:[],batches:[{id:'empty',itemIds:[],waitSeconds:30}]});const run=store.getState().runPreset('launch');await new Promise(resolve=>setTimeout(resolve,0));try{assert.equal(store.getState().run.waitingSeconds,30);}finally{store.getState().cancelRun();await run;}assert.equal(store.getState().run.waitingSeconds,undefined);assert.equal(store.getState().run.status,'cancelled')});


test('单项启动不连带执行其他项目和OBS设置，保留参数并支持失败重试',async()=>{
 setup();mountStore();const selected={id:'only',name:'单项',target:'C:/test/one.exe',kind:'application',args:'--preset test',workingDirectory:'C:/test',delaySeconds:5,enabled:false};let attempts=0;const launched=[];desktop.launchItem=async item=>{launched.push(item);attempts++;if(attempts===1)throw Error('missing');return {status:'started',target:item.target}};desktop.obsRequest=async()=>{throw Error('单项启动不应控制OBS')};store.getState().setSettings({obs:{enabled:true,host:'127.0.0.1',port:4455,password:''}});
 await store.getState().runItem(selected);assert.equal(store.getState().run.status,'partial');assert.equal(launched.length,1);assert.equal(launched[0].args,'--preset test');assert.equal(launched[0].enabled,true);assert.equal(launched[0].delaySeconds,0);await store.getState().retryFailedLaunch();assert.equal(launched.length,2);assert.equal(store.getState().run.status,'completed');assert.equal(store.getState().run.steps.length,1);
});

test('整场投稿成功后在同次操作内刷新列表，不被busy锁跳过',async()=>{setup();mountStore();await store.getState().refreshReplays();api.publishWholeReplay=async()=> 'submitted';api.getReplays=async()=>({items:[{...replay,title:'已更新',canPublishWhole:false,wholePublishReason:'already submitted'}],page:1,total:1,canPublish:true});assert.equal(await store.getState().publishWholeReplay(replay,true),true);assert.equal(store.getState().replays.items[0].title,'已更新');assert.equal(store.getState().replays.items[0].canPublishWhole,false)});

test('未保存直播间资料不能开始直播',async()=>{let calls=0;api.startLive=async()=>{calls++;return {server:'s',key:'k'}};store.setState({roomDraftDirty:true});assert.equal(await store.getState().startBroadcast(),false);assert.equal(calls,0)});
test('直播中OBS不匹配仍启动软件，OBS单独失败',async()=>{let launches=0;desktop.launchItem=async()=>{launches++};store.getState().setSettings({obs:{enabled:true,host:'localhost',port:4455,password:''}});store.getState().savePreset({id:'p',name:'p',obsCollection:'other',items:[{id:'a',name:'a',target:'a.exe',kind:'application',args:'',enabled:true,delaySeconds:0,workingDirectory:''}]});await store.getState().runPreset('apply-live');assert.equal(launches,1);assert.equal(store.getState().run.status,'partial');assert.equal(store.getState().run.steps.find(s=>s.id==='obs').status,'failed')});
test('OBS断线有限重连并恢复真实状态',async()=>{await store.getState().connectObs();let attempts=0;desktop.obsRequest=async()=>{throw Error('offline')};desktop.obsConnect=async()=>{attempts++;throw Error('offline')};await store.getState().refreshObs();for(let i=0;i<5;i++)await store.getState().refreshObs();assert.equal(attempts,3);assert.equal(store.getState().obs.connected,false)});
test('后台同步平台状态不清除失败提示',async()=>{store.setState({error:'保留失败',notice:'保留通知'});api.getRoom=async()=>({...room,liveStatus:1});await store.getState().syncRoom();assert.equal(store.getState().room.liveStatus,1);assert.equal(store.getState().error,'保留失败');assert.equal(store.getState().notice,'保留通知')});
test('推流失败可单独重试，成功后关闭旧失败结果',async()=>{let live=false,stream=false,fail=true,starts=0;const fallback=desktop.obsRequest;api.getRoom=async()=>({...room,liveStatus:live?1:0});api.startLive=async()=>{live=true;starts++;return {server:'s',key:'k'}};desktop.obsRequest=async(type,data)=>{if(type==='StartStream'){if(fail)throw Error('start failed');stream=true}if(type==='GetStreamStatus')return {outputActive:stream};return fallback(type,data)};store.getState().setSettings({obs:{enabled:true,host:'localhost',port:4455,password:''}});await store.getState().connectObs();assert.equal(await store.getState().startBroadcast(),false);assert.equal(live,true);assert.equal(store.getState().run.status,'failed');fail=false;assert.equal(await store.getState().startObsStream(),true);assert.equal(starts,1);assert.equal(store.getState().run.status,'completed');assert.equal(store.getState().error,'')});
test('OBS断线下播可单独结束直播间，保留绑定待恢复后停推',async()=>{let live=false,stream=false,offline=false,stops=0;const fallback=desktop.obsRequest;api.getRoom=async()=>({...room,liveStatus:live?1:0});api.startLive=async()=>{live=true;return {server:'s',key:'k'}};api.stopLive=async()=>{live=false;stops++};desktop.obsRequest=async(type,data)=>{if(offline)throw Error('offline');if(type==='StartStream')stream=true;if(type==='StopStream')stream=false;if(type==='GetStreamStatus')return {outputActive:stream};return fallback(type,data)};store.getState().setSettings({obs:{enabled:true,host:'localhost',port:4455,password:''}});await store.getState().connectObs();assert.equal(await store.getState().startBroadcast(),true);offline=true;assert.equal(await store.getState().stopAll(),false);assert.equal(stops,0);assert.equal(store.getState().stopObsUnconfirmed,true);assert.equal(await store.getState().stopRoom(),true);assert.equal(live,false);assert.equal(stream,true);assert.equal(store.getState().hasBoundObs,true);offline=false;assert.equal(await store.getState().stopAll(),true);assert.equal(stream,false);assert.equal(store.getState().hasBoundObs,false);assert.equal(store.getState().stopObsUnconfirmed,false)});
test('平台状态同步失败显示待确认，成功后清除待确认',async()=>{store.setState({room:{...room},error:'原提示'});api.getRoom=async()=>{throw Error('offline')};assert.equal(await store.getState().syncRoom(),false);assert.equal(store.getState().roomStartUncertain,true);api.getRoom=async()=>({...room,liveStatus:1});assert.equal(await store.getState().syncRoom(),true);assert.equal(store.getState().roomStartUncertain,false);assert.equal(store.getState().error,'原提示')});
test('OBS自动重连成功后同步当前场景和推流状态',async()=>{await store.getState().connectObs();const fallback=desktop.obsRequest;desktop.obsRequest=async()=>{throw Error('offline')};await store.getState().refreshObs();desktop.obsRequest=async(type,data)=>type==='GetStreamStatus'?{outputActive:true}:type==='GetSceneList'?{scenes:[{sceneName:'New'}],currentProgramSceneName:'New'}:fallback(type,data);assert.equal(await store.getState().refreshObs(),true);assert.equal(store.getState().obs.scene,'New');assert.equal(store.getState().obs.streaming,true);assert.equal(store.getState().obs.connected,true)});

test('开播恢复保留随后其他操作的错误和验证入口',async()=>{await store.getState().connectObs();store.setState({room:{...room,liveStatus:1},run:{mode:'start-live',status:'failed',error:'推流失败',steps:[{id:'stream',label:'stream',status:'failed'}]},error:'封面读取失败',verificationUrl:'https://example.test/verify'});const fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>type==='GetStreamStatus'?{outputActive:true}:fallback(type,data);await store.getState().refreshObs();assert.equal(store.getState().run.status,'completed');assert.equal(store.getState().error,'封面读取失败');assert.equal(store.getState().verificationUrl,'https://example.test/verify')});
test('停推未确认重启后恢复提示与绑定，不自动连接，完成后清除',async()=>{storage.set('bb-colive-live-control-binding',JSON.stringify({mid:'1',roomId:645306,obs:{host:'localhost',port:4455,password:'',enabled:true},stopObsUnconfirmed:true}));let connects=0;desktop.obsConnect=async()=>{connects++};mountStore();assert.equal(store.getState().stopObsUnconfirmed,true);assert.equal(store.getState().hasBoundObs,true);assert.equal(connects,0);assert.equal(await store.getState().stopAll(),true);assert.equal(store.getState().stopObsUnconfirmed,false);assert.equal(storage.has('bb-colive-live-control-binding'),false)});
test('后台确认推流恢复只关闭开播自身错误',async()=>{await store.getState().connectObs();store.setState({room:{...room,liveStatus:1},run:{mode:'start-live',status:'failed',error:'推流失败',steps:[{id:'stream',label:'stream',status:'failed'}]},error:'推流失败',errorSource:'start-live',verificationUrl:'https://example.test/verify'});const fallback=desktop.obsRequest;desktop.obsRequest=async(type,data)=>type==='GetStreamStatus'?{outputActive:true}:fallback(type,data);await store.getState().refreshObs();assert.equal(store.getState().error,'');assert.equal(store.getState().verificationUrl,undefined);assert.equal(store.getState().run.status,'completed')});
test('重启后再次停推失败仍保存待处理状态，其他账号不能清除',async()=>{storage.set('bb-colive-live-control-binding',JSON.stringify({mid:'1',roomId:645306,obs:{host:'localhost',port:4455,password:'',enabled:true},stopObsUnconfirmed:true}));mountStore();desktop.obsConnect=async()=>{throw Error('offline')};assert.equal(await store.getState().stopAll(),false);assert.equal(JSON.parse(storage.get('bb-colive-live-control-binding')).stopObsUnconfirmed,true);session={mid:'2',cookie:'other'};assert.equal(await store.getState().stopAll(),false);assert.equal(store.getState().stopObsUnconfirmed,true);assert.equal(JSON.parse(storage.get('bb-colive-live-control-binding')).mid,'1')});


test('回放下载记录同一任务的分段和完成，不含地址与路径',async()=>{
 await store.getState().refreshReplays();
 api.prepareReplayDownload=async()=>({status:'ready',urls:['https://example.test/one','https://example.test/two']});
 await store.getState().downloadReplay(replay);
 const records=diagnosticRecords.filter(r=>r[1].startsWith('replay-download'));
 assert.deepEqual(records.filter(r=>r[1]==='replay-download').map(r=>r[2]),['started','preparing','downloading','completed']);
 assert.equal(records.filter(r=>r[1]==='replay-download-part').length,2);
 assert.equal(new Set(records.map(r=>r[3].requestId)).size,1);
 assert.doesNotMatch(JSON.stringify(records),/example.test|replay.mp4/);
});
test('取消保存回放记录取消终态，不请求下载',async()=>{
 await store.getState().refreshReplays();
 globalThis.__lc.save=async()=>null;
 assert.equal(await store.getState().downloadReplay(replay),false);
 assert.deepEqual(diagnosticRecords.filter(r=>r[1]==='replay-download').map(r=>r[2]),['started','cancelled']);
});

test('启动批次和步骤共享编号，失败继续且保留最终结果',async()=>{
 desktop.launchItem=async()=>{throw Error('launch failed')};
 store.getState().savePreset({id:'diagnostic',name:'private preset',items:[{id:'a',name:'private app',target:'a.exe',kind:'application',args:'',enabled:true,delaySeconds:0,workingDirectory:''}]});
 await store.getState().runPreset('launch');
 const batch=diagnosticRecords.filter(r=>r[1]==='launch-batch');assert.equal(batch[0][2],'started');assert.equal(batch.at(-1)[2],'partial');
 const step=diagnosticRecords.find(r=>r[1]==='launch-step');assert.equal(step[3].batchId,batch[0][3].batchId);assert.ok(!JSON.stringify(diagnosticRecords).includes('private'));
});

test('management refresh rejects results after an account switch',async()=>{const pending=deferred();api.getRoomManagement=()=>pending.promise;const result=store.getState().loadManagement('admins');session={mid:'2',cookie:'other'};pending.resolve({roomId:645306,items:[],page:1,pages:1});await assert.rejects(result)});
test('management change verifies the current room before any remote write',async()=>{let writes=0;api.changeRoomManagement=async()=>{writes++};assert.equal(await store.getState().changeManagement({roomId:2,kind:'blocked',uid:'77',action:'add'}),false);assert.equal(writes,0);assert.equal(await store.getState().changeManagement({roomId:645306,kind:'blocked',uid:'77',action:'add'}),true);assert.equal(writes,1)});

test('extra-cover save cannot replace the main cover and stops on changed accounts',async()=>{let main=0,extra=0;api.getRoom=async()=>({...room,multiCover:{hasPermission:true,covers:[],tips:''}});api.setRoomInfo=async()=>{main++};api.setMultiCover=async()=>{extra++};api.getCoverHistory=async()=>[];api.uploadCover=async()=> 'https://i0.hdslb.com/test.jpg';assert.equal(await store.getState().saveEditedCover([1],'image/jpeg','test.jpg',{roomId:645306}),true);assert.equal(main,0);assert.equal(extra,1);const pending=deferred();api.uploadCover=()=>pending.promise;const result=store.getState().saveEditedCover([1],'image/jpeg','test.jpg',{roomId:645306});await new Promise(r=>setTimeout(r,0));session={mid:'2',cookie:'other'};pending.resolve('https://i0.hdslb.com/other.jpg');assert.equal(await result,false);assert.equal(extra,1);assert.equal(main,0)});

test('management reuses the confirmed room and does not lock unrelated controls',async()=>{store.setState({room:{...room}});let reads=0,writes=0;const gate=deferred();api.getRoom=async()=>{reads++;return{...room}};api.changeRoomManagement=async()=>{writes++;await gate.promise};const first=store.getState().changeManagement({roomId:645306,kind:'blocked',uid:'7',action:'remove'});const second=store.getState().changeManagement({roomId:645306,kind:'admins',uid:'8',action:'remove'});assert.equal(store.getState().busy,false);assert.equal(reads,0);assert.equal(writes,2);gate.resolve();assert.equal(await first,true);assert.equal(await second,true)});

test('management reads and successful writes publish shared state for the same account',async()=>{store.setState({room:{...room}});api.getRoomManagement=async()=>({roomId:645306,kind:'blocked',page:1,pages:1,items:[]});await store.getState().loadManagement('blocked');assert.equal(managementUpdates[0][0],'page');assert.equal(managementUpdates[0][1],'1:645306');api.changeRoomManagement=async()=>{};await store.getState().changeManagement({roomId:645306,kind:'muted',uid:'7',action:'add',hours:0});assert.equal(managementUpdates.at(-1)[0],'change');assert.equal(managementUpdates.at(-1)[2].hours,0);api.setGlobalMute=async()=>{};await store.getState().changeGlobalMute({roomId:645306,type:'all',level:1,minute:0});assert.equal(managementUpdates.at(-1)[0],'global')});


test('封面后续校验失败记录操作失败而不是接口成功',async()=>{
 api.setMultiCover=async()=>{throw Error('missing cover id')};api.getRoom=async()=>({...room,multiCover:{hasPermission:true,covers:[]}});
 assert.equal(await store.getState().saveCoverUrl('https://private.test/cover',{roomId:645306}),false);
 const records=diagnosticRecords.filter(r=>r[1]==='saveCoverUrl');
 assert.deepEqual(records.map(r=>r[2]),['started','failure']);
 assert.equal(records[0][3].requestId,records[1][3].requestId);
 assert.equal(JSON.stringify(records).includes('private.test'),false);
});
test('菜单管理最终结果保留事件与操作关联',async()=>{
 api.changeRoomManagement=async()=>{};store.setState({room});
 assert.equal(await store.getState().changeManagement({roomId:645306,kind:'blocked',action:'add',uid:'17'},{eventId:'event-17',requestId:'operation-17'}),true);
 const records=diagnosticRecords.filter(r=>r[1]==='management-change');
 assert.deepEqual(records.map(r=>r[2]),['started','success']);
 assert(records.every(r=>r[3].eventId==='event-17'&&r[3].requestId==='operation-17'&&r[3].roomId===645306));
 assert.equal(JSON.stringify(records).includes('"uid"'),false);
});

test('资料、公告、封面后续刷新及回放刷新沿用同次操作关联',async()=>{
 const requests=[];api.setRoomInfo=async()=>{};api.setAnnouncement=async()=>{};api.uploadCover=async()=>'';api.getCoverHistory=async()=>[];
 api.withDiagnostics=context=>{const scoped={...api};for(const name of ['setRoomInfo','setAnnouncement','uploadCover','getRoom','getCoverHistory','getReplays'])scoped[name]=async(...args)=>{requests.push({name,requestId:context.requestId});return api[name](...args)};return scoped};
 for(const [name,args] of [['saveRoom',[{title:'next'}]],['saveAnnouncement',['notice']],['saveEditedCover',[[1],'image/jpeg','private.jpg']],['refreshReplays',[1]]]){
  requests.length=0;assert.equal(await store.getState()[name](...args),true);const parent=diagnosticRecords.filter(r=>r[1]===name&&r[2]==='started').at(-1)[3].requestId;
  assert(requests.length>0);assert(requests.every(r=>r.requestId===parent),name);
 }
});

test('验证后仅关联同账号手动重试，区分再次要求验证、失败和开播通过',async()=>{
 const state=store.getState;
 const success=api.startLive;
 const verify=async()=>{throw Object.assign(Error('验证'),{code:60043,qrCode:'private-qr'})};
 api.startLive=verify;
 const retries=()=>diagnosticRecords.filter(r=>r[1]==='verification-retry');
 await state().startBroadcast();
 const id=state().verificationRequestId;
 assert.ok(id);
 state().clearFeedback();
 assert.equal(retries().length,0);
 await state().startRoom();
 assert.equal(retries()[0][3].batchId,id);
 api.startLive=async()=>{throw Error('network')};
 await state().startRoom();
 api.startLive=verify;
 await state().startRoom();
 onSessionChange({session:null},{session});
 await state().startRoom();
 api.startLive=success;
 await state().startBroadcast();
 assert.deepEqual(retries().map(r=>r[2]),['blocked','failure','success']);
 assert.doesNotMatch(JSON.stringify(retries()),/private-qr|cookie/);
});
test('扫码验证支持两种开播入口，关闭、换账号和再次开播均清除旧码',async()=>{
 let attempts=0;
 api.startLive=async()=>{attempts++;throw Object.assign(Error('验证'),{qrCode:'private-qr',verificationUrl:'https://live.bilibili.com/private-link'})};
 const state=store.getState;
 await state().startBroadcast();
 assert.equal(state().qrCode,'private-qr');
 assert.equal(attempts,1);
 assert.doesNotMatch(JSON.stringify([diagnosticRecords,[...storage]]),/private-qr|private-link/);
 state().clearFeedback();
 assert.equal(state().qrCode,undefined);
 assert.equal(state().verificationUrl,undefined);
 await state().startRoom();
 assert.equal(state().qrCode,'private-qr');
 onSessionChange({session:null},{session});
 assert.equal(state().qrCode,undefined);
 await state().startBroadcast();
 api.startLive=async()=>{throw Error('other')};
 await state().startBroadcast();
 assert.equal(state().qrCode,undefined);
 assert.equal(state().verificationUrl,undefined);
});
test('平台确认已开播即清除扫码提示，无需连接 OBS',async()=>{
 api.startLive=async()=>{throw Object.assign(Error('验证'),{qrCode:'private-qr'})};
 await store.getState().startBroadcast();
 assert.equal(store.getState().qrCode,'private-qr');
 api.getRoom=async()=>({...room,liveStatus:1});
 await store.getState().syncRoom();
 assert.equal(store.getState().qrCode,undefined);
 assert.equal(store.getState().error,'');
});

test('已开播后轮询 OBS 和房间不再产生新的完成提示',async()=>{
 await store.getState().connectObs();
 const fallback=desktop.obsRequest;
 desktop.obsRequest=async(type,data)=>type==='GetStreamStatus'?{outputActive:true}:fallback(type,data);
 api.getRoom=async()=>({...room,liveStatus:1});
 store.setState({room:await api.getRoom(),run:{mode:'start-live',status:'failed',steps:[{id:'stream',status:'failed'}]}});
 await store.getState().refreshObs();
 const completed=store.getState().run;
 assert.equal(completed.status,'completed');
 await store.getState().refreshObs();
 await store.getState().syncRoom();
 assert.strictEqual(store.getState().run,completed);
});
test('分区加载复用请求，网络恢复后可选，平台拒绝时允许手动刷新',async()=>{
 let attempts=0;
 api.getAreas=async()=>{if(++attempts===1)throw new AreaTransportError();return [{id:3}]};
 const first=store.getState().refreshAreas();
 assert.equal(first,store.getState().refreshAreas());
 assert.equal(await first,true);
 assert.equal(attempts,2);
 api.getAreas=async()=>{attempts++;throw Error('platform')};
 assert.equal(await store.getState().refreshAreas(),false);
 assert.equal(attempts,3);
 assert.deepEqual(store.getState().areas,[{id:3}]);
 assert.equal(store.getState().areaLoadFailed,true);
 api.getAreas=async()=>[{id:4}];
 assert.equal(await store.getState().refreshAreas(),true);
 assert.equal(store.getState().areaLoadFailed,false);
 assert.deepEqual(store.getState().areas,[{id:4}]);
});

test('切换账号丢弃旧分区响应，允许在当前选择器刷新',async()=>{
 const response=deferred();
 api.getAreas=()=>response.promise;
 const before=store.getState().refreshAreas();
 await Promise.resolve();
 session={mid:'2',cookie:'new'};
 response.resolve([{id:7}]);
 assert.equal(await before,false);
 assert.equal(store.getState().areaLoadFailed,true);
 assert.deepEqual(store.getState().areas,[]);
 api.getAreas=async()=>[{id:8}];
 assert.equal(await store.getState().refreshAreas(),true);
 assert.deepEqual(store.getState().areas,[{id:8}]);
});
