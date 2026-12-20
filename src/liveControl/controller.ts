import {getChangedSettingPaths} from '../diagnostics/featureDiagnostics';
import {recordManagementChange,syncManagementPage,setRoomGlobalMute,useManagementStatuses} from './userManagementState';
import {create} from 'zustand';
import {recordOperation} from '../diagnostics/operationDiagnostics';
import {persist} from 'zustand/middleware';
import {save} from '@tauri-apps/plugin-dialog';
import {downloadDir,join} from '@tauri-apps/api/path';
import {listen} from '@tauri-apps/api/event';
import {useSession} from '../stores/session';
import {syncReplayMetadata} from '../archive/replaySync.ts';
import {roomSessions} from '../obs/sharedRoomConnection.ts';
import {AreaTransportError,createLiveControlApi} from './api';
import * as desktop from './desktop';
import {executeLaunchBatches,sameService,connectObsWhenReady} from './flow';
import {cc} from './controllerMessages';
import type {LiveControlState,LiveControlSettings,LiveControlApi,ObsStatus,ObsConnectionSettings,StartupPreset,LaunchStep,LiveReplay,DownloadProgress} from './types';
const defaults:LiveControlSettings={presets:[{id:'default',name:'',items:[]}],activePresetId:'default',favoriteAreaIds:[],obs:{enabled:false,host:'127.0.0.1',port:4455,password:''}};
const disconnected:ObsStatus={connected:false,profiles:[],collections:[],scenes:[],streaming:false,recording:false};
let abortRun:AbortController|undefined;
let reconnectAttempts=0;
let syncingObs=false,syncingRoom=false;
let connectedSettings:ObsConnectionSettings|undefined;
type BroadcastBinding={api:LiveControlApi;mid:string;roomId:number;obs?:ObsConnectionSettings;profile?:string;original?:Record<string,unknown>;written?:Record<string,unknown>;stopObsUnconfirmed?:boolean;recovered?:boolean};
let binding:BroadcastBinding|undefined;
function requiresVerification(error:unknown){
 const value=error as {code?:number;qrCode?:string;verificationUrl?:string};
 return value?.code===60024||value?.code===60043||!!value?.qrCode||!!value?.verificationUrl;
}
let pendingVerification:{roomId:number;requestId:string;time:number}|undefined;
const bindingStorageKey='bb-colive-live-control-binding';
function saveBinding(){if(binding){const {api:_api,recovered:_recovered,...record}=binding;window.localStorage.setItem(bindingStorageKey,JSON.stringify(record));}else window.localStorage.removeItem(bindingStorageKey);}
function savedBinding():Omit<BroadcastBinding,'api'>|undefined{const stored=window.localStorage.getItem(bindingStorageKey);return stored?JSON.parse(stored):undefined;}
let cachedApi:{mid:string;cookie:string;api:LiveControlApi}|undefined;
const replaySources=new Map<string,LiveControlApi>();
const downloadTasks=new Map<string,{abort:AbortController;taskId:string}>();
function accountApi(){const session=useSession.getState().session;if(!session)throw Error(cc('loginRequired'));if(!cachedApi||cachedApi.mid!==session.mid||cachedApi.cookie!==session.cookie)cachedApi={mid:session.mid,cookie:session.cookie,api:createLiveControlApi({mid:session.mid,cookie:session.cookie})};return cachedApi.api;}
function accountSnapshot(context?:{requestId?:string;eventId?:string}){const session=useSession.getState().session;if(!session)throw Error(cc('loginRequired'));return {mid:session.mid,cookie:session.cookie,api:context?accountApi().withDiagnostics({...context,roomId:useLiveControlStore.getState().room?.uid===session.mid?useLiveControlStore.getState().room?.roomId:undefined}):accountApi()};}
type AccountSnapshot=ReturnType<typeof accountSnapshot>;
function sameAccount(account:AccountSnapshot){const session=useSession.getState().session;return session?.mid===account.mid&&session.cookie===account.cookie;}
function replayApi(liveKey:string){const api=replaySources.get(liveKey);if(!api||api!==accountApi())throw Error(cc('replayRefresh'));return api;}
function wait(ms:number,signal?:AbortSignal){return new Promise<void>(resolve=>{if(signal?.aborted)return resolve();const done=()=>{clearTimeout(timer);signal?.removeEventListener('abort',done);resolve();};const timer=setTimeout(done,ms);signal?.addEventListener('abort',done,{once:true});});}
class CancelledRun extends Error {}
function checkCancelled(signal?:AbortSignal){if(signal?.aborted)throw new CancelledRun();}
function checkAccount(account:AccountSnapshot,signal?:AbortSignal){checkCancelled(signal);if(!sameAccount(account))throw new CancelledRun(cc('accountChanged',{mid:account.mid}));}
const sameConnection=(a?:ObsConnectionSettings,b?:ObsConnectionSettings)=>!!a&&!!b&&a.host===b.host&&a.port===b.port&&a.password===b.password;
async function outputStopped(){for(let i=0;i<20;i++){const status=await desktop.obsRequest<{outputActive:boolean}>('GetStreamStatus');if(!status.outputActive)return;await wait(250);}throw Error(cc('stopping'));}
export const useLiveControlStore=create<LiveControlState>()(persist((set,get):LiveControlState=>{
 const fail=(error:unknown,errorSource?:'start-live',requestId?:string)=>{
  const verification=error as {code?:number;verificationUrl?:string;qrCode?:string};
  const qrCode=errorSource==='start-live'?verification?.qrCode:undefined;
  const verificationUrl=verification?.verificationUrl;
  const needsVerification=errorSource==='start-live'&&requiresVerification(error);
  set({errorSource,error:error instanceof Error?error.message:String(error),verificationUrl,qrCode,verificationRequestId:needsVerification?requestId:undefined,
   ...(needsVerification?{run:{status:'idle' as const,steps:[]}}:{})});
  return false;
 };
 const restoreBinding=()=>{const record=binding||savedBinding();if(!record)return;if(useSession.getState().session?.mid!==record.mid)throw Error(cc('originalAccountRequired',{mid:record.mid}));if(!binding){binding={...record,api:accountApi(),recovered:true};set({roomStartUncertain:true});}else binding.api=accountApi();};
 const action=async(operation:string,work:(requestId:string)=>Promise<void>,loading=false,errorSource?:'start-live')=>{
  const requestId=crypto.randomUUID(),started=Date.now(),roomId=get().room?.roomId;
  if(get().busy){recordOperation('live-control',operation,'skipped',{requestId,roomId,reason:'busy'});return false}
  recordOperation('live-control',operation,'started',{requestId,roomId});
  set({busy:true,loading,error:'',errorSource:undefined,notice:'',verificationUrl:undefined,qrCode:undefined,verificationRequestId:undefined});
  try{restoreBinding();await work(requestId);recordOperation('live-control',operation,['startBroadcast','runItem','runPreset','retryFailedLaunch'].includes(operation)&&['cancelled','failed','partial'].includes(get().run.status)?get().run.status:'success',{requestId,roomId:get().room?.roomId??roomId,durationMs:Date.now()-started});return true}
  catch(error){recordOperation('live-control',operation,error instanceof CancelledRun?'cancelled':'failure',{requestId,roomId,durationMs:Date.now()-started,errorClass:error instanceof CancelledRun?'account-or-run-changed':'operation'},{message:error instanceof Error?error.message:String(error)});return fail(error,errorSource,requestId)}
  finally{set({busy:false,loading:false,hasBoundObs:!!(binding?.obs||savedBinding()?.obs)})}
 };
 const roomChanged=(account:AccountSnapshot)=>{
  checkAccount(account);
  const room=get().room;
  if(room?.uid===account.mid)roomSessions.refreshRoom(room.roomId);
 };
 let areaRequest:Promise<boolean>|undefined;
 const refreshAreas=()=>{
  if(areaRequest)return areaRequest;
  set({areaLoadFailed:false});
  areaRequest=Promise.resolve().then(async()=>{
   const account=accountSnapshot();
   for(const delay of [0,1000,3000]){
    if(delay)await wait(delay);
    if(!sameAccount(account))break;
    try{
     const areas=await account.api.getAreas();
     if(!sameAccount(account))break;
     if(areas.length){set({areas,areaLoadFailed:false});return true;}
    }catch(error){
     if(!(error instanceof AreaTransportError))break;
    }
   }
   set({areaLoadFailed:true});
   return false;
  }).catch(()=>{set({areaLoadFailed:true});return false;}).finally(()=>{areaRequest=undefined;});
  return areaRequest;
 };
 const ownRoom=async(account:AccountSnapshot=accountSnapshot())=>{const room=await account.api.getRoom();checkAccount(account);set({room});return {api:account.api,room};};
 const reconcileBroadcast=()=>{const state=get();
  if(state.room?.liveStatus===1)pendingVerification=undefined;
  if(state.room?.liveStatus===1 && state.errorSource==='start-live' && (state.qrCode||state.verificationUrl))state.clearFeedback();
  if(state.run.mode==='start-live'&&state.run.status==='failed'&&state.room?.liveStatus===1&&state.obs.connected&&state.obs.streaming){set({...(state.errorSource==='start-live'?{error:'',errorSource:undefined,verificationUrl:undefined,qrCode:undefined,verificationRequestId:undefined}:{}),run:{...state.run,status:'completed',error:undefined,steps:state.run.steps.map(step=>({...step,status:'completed',message:undefined}))}})}};
 const refreshObs=async()=>{try{
  const [version,profiles,collections,scenes,stream,record,stats]=await Promise.all([
   desktop.obsRequest<{obsVersion:string}>('GetVersion'),desktop.obsRequest<{profiles:string[];currentProfileName:string}>('GetProfileList'),desktop.obsRequest<{sceneCollections:string[];currentSceneCollectionName:string}>('GetSceneCollectionList'),desktop.obsRequest<{scenes:{sceneName:string}[];currentProgramSceneName:string}>('GetSceneList'),desktop.obsRequest<{outputActive:boolean;outputBytes:number;outputDuration:number;outputSkippedFrames:number}>('GetStreamStatus'),desktop.obsRequest<{outputActive:boolean}>('GetRecordStatus'),desktop.obsRequest<Record<string,number>>('GetStats')]);
  set({obs:{connected:true,version:version.obsVersion,profile:profiles.currentProfileName,collection:collections.currentSceneCollectionName,scene:scenes.currentProgramSceneName,profiles:profiles.profiles,collections:collections.sceneCollections,scenes:scenes.scenes.map(s=>s.sceneName),streaming:stream.outputActive,recording:record.outputActive,stats:{cpuUsage:stats.cpuUsage,memoryUsage:stats.memoryUsage,activeFps:stats.activeFps,renderSkippedFrames:stats.renderSkippedFrames,outputSkippedFrames:stream.outputSkippedFrames,outputBytes:stream.outputBytes,outputDuration:stream.outputDuration}}});
  reconnectAttempts=0;reconcileBroadcast();
 }catch(error){set(state=>({obs:{...state.obs,connected:false,error:error instanceof Error?error.message:String(error)}}));throw error;}};
 const connect=async(settings:ObsConnectionSettings={...get().settings.obs})=>{
  try{await desktop.obsConnect(settings);connectedSettings={...settings};await refreshObs();}catch(error){set(state=>({obs:{...state.obs,connected:false,error:error instanceof Error?error.message:String(error)}}));throw error;}
  set({localCollections:[]});
 };
 const boundObs=async(allowRecovery=false)=>{if(binding?.obs&&(!get().obs.connected||!sameConnection(connectedSettings,binding.obs))){if(binding.recovered&&!allowRecovery)throw Error(cc('restoreBroadcastFirst'));await connect(binding.obs);}};
 const restoreService=async()=>{
  const target=binding;if(!target?.original||!target.written)return;
  await boundObs();const status=await desktop.obsRequest<{outputActive:boolean}>('GetStreamStatus');if(status.outputActive)throw Error(cc('stopBeforeRestore'));
  const profile=await desktop.obsRequest<{currentProfileName:string}>('GetProfileList');if(profile.currentProfileName!==target.profile)throw Error(cc('profileChanged',{profile:target.profile}));
  const current=await desktop.obsRequest<Record<string,unknown>>('GetStreamServiceSettings');
  if(sameService(current,target.written)){
   const originalSettings=target.original.streamServiceSettings as Record<string,unknown>;
   const emptyRtmp=(target.original.streamServiceType==='rtmp_common'||target.original.streamServiceType==='rtmp_custom')&&Object.keys(originalSettings).length===0;
   await desktop.obsRequest('SetStreamServiceSettings',emptyRtmp?{...target.original,streamServiceSettings:{key:''}}:target.original);
  }
  target.original=undefined;target.written=undefined;saveBinding();
 };
 const beginRoom=async(requestId:string,signal?:AbortSignal,account:AccountSnapshot=accountSnapshot())=>{
  if(binding&&(binding.written||get().roomStartUncertain||get().room?.liveStatus===1))throw Error(cc('previousBroadcast'));
  checkAccount(account,signal);const api=account.api;const room=await api.getRoom();checkAccount(account,signal);set({room});if(room.liveStatus===1)throw Error(cc('alreadyLive'));
  binding={api,mid:account.mid,roomId:room.roomId};saveBinding();set({roomStartUncertain:true});
  let info;
  const previous=pendingVerification;
  pendingVerification=undefined;
  const retry=previous?.roomId===room.roomId && Date.now()-previous.time<15*60_000;
  const reportRetry=(outcome:string)=>{
   if(!retry)return;
   const data={requestId,batchId:previous.requestId,roomId:room.roomId};
   recordOperation('live-control','verification-retry',outcome,data,data);
  };
  try{info=await api.withDiagnostics({requestId,roomId:room.roomId}).startLive(room.areaId);reportRetry('success');}catch(error){
   const required=requiresVerification(error);
   if(required && sameAccount(account))pendingVerification={requestId,roomId:room.roomId,time:Date.now()};
   reportRetry(required?'blocked':'failure');
   try{const actual=await api.getRoom();set({room:actual,roomStartUncertain:false});if(actual.liveStatus!==1){binding=undefined;saveBinding();}}catch{set({notice:cc('roomStatusUnknown')});}
   checkAccount(account,signal);
   throw error;
  }
  set({streamInfo:info,room:{...room,liveStatus:1},roomStartUncertain:false});
  try{const actual=await api.getRoom();set({room:actual,roomStartUncertain:actual.liveStatus!==1});if(actual.liveStatus!==1)set({notice:cc('roomStatusUnknown')});}catch{set({notice:cc('startedRefreshFailed')});}
 };
 const pushObs=async(signal?:AbortSignal,account:AccountSnapshot=accountSnapshot())=>{
  checkAccount(account,signal);
  const info=get().streamInfo;if(!info)throw Error(cc('roomFirst'));if(!get().obs.connected||!connectedSettings)throw Error(cc('connectObs'));if(!binding)throw Error(cc('getStreamAgain'));
  if(binding.obs){await boundObs();checkAccount(account,signal);}
  const status=await desktop.obsRequest<{outputActive:boolean}>('GetStreamStatus');if(status.outputActive)throw Error(cc('obsAlreadyStreaming'));
  checkAccount(account,signal);
  const written={streamServiceType:'rtmp_custom',streamServiceSettings:{server:info.server,key:info.key,use_auth:false}};
  const profile=await desktop.obsRequest<{currentProfileName:string}>('GetProfileList');checkAccount(account,signal);
  if(binding.original&&binding.written&&binding.profile!==profile.currentProfileName){await restoreService();checkAccount(account,signal);}
  const original=binding.original||await desktop.obsRequest<Record<string,unknown>>('GetStreamServiceSettings');checkAccount(account,signal);
  binding.obs={...connectedSettings};binding.profile=profile.currentProfileName;binding.original=original;binding.written=written;saveBinding();
  try{await desktop.obsRequest('SetStreamServiceSettings',written);checkAccount(account,signal);await desktop.obsRequest('StartStream');await refreshObs();}
  catch(error){try{await restoreService();}catch(restoreError){set({notice:cc('restoreFailed',{error:String(restoreError)})});}throw error;}
 };
 const stopRoom=async()=>{
  const target=binding;const api=target?.api||accountApi();await api.stopLive();let room=await api.getRoom();
  for(let i=0;room.liveStatus===1&&i<10;i++){await wait(400);room=await api.getRoom();}
  set({room});if(room.liveStatus===1)throw Error(cc('platformStillLive'));
  set({streamInfo:undefined,roomStartUncertain:false});if(target&&!target.original&&!target.written){binding=undefined;saveBinding();}
 };
 let launchBatchId:string|undefined;
 const updateStep=(id:string,status:LaunchStep['status'],message?:string)=>{recordOperation('live-control','launch-step',status,{batchId:launchBatchId,stepId:id},message?{message}:undefined);set(state=>({run:{...state.run,current:id,steps:state.run.steps.map(step=>step.id===id?{...step,status,message}:step)}}));};
 let retryLaunch:{preset:StartupPreset;obsSettings:ObsConnectionSettings;mode:'launch'|'apply-live'}|undefined;
 const validateTarget=(preset:StartupPreset)=>{
  const obs=get().obs;
  if(preset.obsProfile&&preset.obsProfile!==obs.profile||preset.obsCollection&&preset.obsCollection!==obs.collection||preset.obsScene&&preset.obsSceneCollection&&preset.obsSceneCollection!==obs.collection)throw Error(cc('obsTargetMismatch'));
  if(preset.obsScene&&!obs.scenes.includes(preset.obsScene))throw Error(cc('obsSceneMissing'));
 };
 const loadTarget=async(profile?:string,collection?:string,guard:()=>void=()=>{})=>{
  if(!get().obs.connected)throw Error(cc('connectObs'));await refreshObs();guard();
  const change=!!profile&&profile!==get().obs.profile||!!collection&&collection!==get().obs.collection;
  if(change&&(get().obs.streaming||get().obs.recording))throw Error(cc('obsOutputActive'));
  if(change&&binding?.original&&binding.written){await restoreService();guard();}
  if(profile&&profile!==get().obs.profile){await desktop.obsRequest('SetCurrentProfile',{profileName:profile});guard();}
  if(collection&&collection!==get().obs.collection){await desktop.obsRequest('SetCurrentSceneCollection',{sceneCollectionName:collection});guard();}
  await refreshObs();guard();
  if(profile&&profile!==get().obs.profile||collection&&collection!==get().obs.collection)throw Error(cc('obsTargetMismatch'));
 };
 const runLaunch=async(preset:StartupPreset,obsSettings:ObsConnectionSettings,mode:'launch'|'apply-live',failedIds?:Set<string>)=>{
  launchBatchId=crypto.randomUUID();recordOperation('live-control','launch-batch','started',{batchId:launchBatchId,mode});
  abortRun=new AbortController();const signal=abortRun.signal,guard=()=>checkCancelled(signal);
  const steps:LaunchStep[]=failedIds?get().run.steps.map(step=>failedIds.has(step.id)?{...step,status:'pending',message:undefined}:step):preset.items.filter(i=>i.enabled).map(i=>({id:i.id,label:i.name,status:'pending'}));
  if(obsSettings.enabled&&!failedIds)steps.push({id:'obs',label:cc('prepareObs'),status:'pending'});
  set({run:{status:'running',mode,presetName:preset.name,steps}});
  try{

   let startedObs=false;
   const running=await desktop.getRunningLaunchItems(false);guard();
   const items=preset.items.map(item=>({...item,enabled:item.enabled&&(!failedIds||failedIds.has(item.id))}));
   await executeLaunchBatches({...preset,items},{running,cancelled:()=>signal.aborted,wait:async seconds=>{set(state=>({run:{...state.run,waitingSeconds:seconds}}));recordOperation('live-control','launch-wait','started',{batchId:launchBatchId,delayMs:seconds*1000});try{await wait(seconds*1000,signal);}finally{set(state=>({run:{...state.run,waitingSeconds:undefined}}));}},launch:async item=>{guard();const result=await desktop.launchItem(item,launchBatchId);if(result?.status==='started'&&[item.target,item.resolvedPath].some(path=>path&&/(?:^|[\\/])obs64\.exe$/i.test(path)))startedObs=true;return result;},progress:updateStep});guard();
   if(obsSettings.enabled&&(!failedIds||failedIds.has('obs'))){
    updateStep('obs','running');
    try{
     if(mode==='launch'){
      if(binding?.original&&binding.written&&!sameConnection(obsSettings,binding.obs)){await restoreService();guard();}
      await connectObsWhenReady(()=>connect(obsSettings),{started:startedObs,check:guard,now:Date.now,wait:ms=>wait(ms,signal)});guard();
      await loadTarget(preset.obsProfile,preset.obsCollection,guard);
     }else{if(!get().obs.connected)throw Error(cc('connectObs'));if(!sameConnection(connectedSettings,obsSettings))throw Error(cc('obsTargetMismatch'));await refreshObs();guard();}
     validateTarget(preset);
     if(preset.obsScene){await desktop.obsRequest('SetCurrentProgramScene',{sceneName:preset.obsScene});guard();}
     await refreshObs();guard();updateStep('obs','completed');
    }catch(error){if(error instanceof CancelledRun)throw error;updateStep('obs','failed',error instanceof Error?error.message:String(error));}
   }
   guard();set(state=>({run:{...state.run,status:state.run.steps.some(step=>step.status==='failed')?'partial':'completed'}}));
  }catch(error){
   if(error instanceof CancelledRun){set(state=>({notice:cc('cancelled'),run:{...state.run,status:'cancelled',steps:state.run.steps.map(step=>step.status==='pending'||step.status==='running'?{...step,status:'cancelled'}:step)}}));return;}
   set(state=>({run:{...state.run,status:'failed',error:error instanceof Error?error.message:String(error)}}));throw error;
  }finally{recordOperation('live-control','launch-batch',get().run.status,{batchId:launchBatchId,count:get().run.steps.length,failed:get().run.steps.filter(step=>step.status==='failed').length});abortRun=undefined;launchBatchId=undefined;}
 };
 return {
  room:undefined,areas:[],covers:[],settings:defaults,obs:disconnected,loading:false,busy:false,error:'',notice:'',run:{status:'idle',steps:[]},downloads:{},localCollections:[],roomStartUncertain:!!savedBinding(),hasBoundObs:!!savedBinding()?.obs,stopObsUnconfirmed:!!savedBinding()?.stopObsUnconfirmed,
  syncRoom:async()=>{if(get().busy||syncingRoom||!useSession.getState().session)return false;syncingRoom=true;try{const account=accountSnapshot();if(binding&&binding.mid!==account.mid)return false;const room=await account.api.getRoom();if(!sameAccount(account)||get().busy)return false;set({room,roomStartUncertain:false});reconcileBroadcast();return true;}catch{if(get().room)set({roomStartUncertain:true});return false;}finally{syncingRoom=false;}},
  clearFeedback:()=>set({error:'',errorSource:undefined,notice:'',verificationUrl:undefined,qrCode:undefined,verificationRequestId:undefined}),
  refreshRoom:()=>action('refreshRoom',async(requestId)=>{await ownRoom(accountSnapshot({requestId}));if(binding)set({roomStartUncertain:false});},true),
  refreshAreas,
  refreshCovers:async()=>{try{set({covers:await accountApi().getCoverHistory()});return true;}catch(e){return fail(e);}},
  saveRoom:patch=>action('saveRoom',async(requestId)=>{const account=accountSnapshot({requestId});await account.api.setRoomInfo(patch);roomChanged(account);await ownRoom(account);set({notice:cc('roomSaved')});}),
  saveRoomDetails:patch=>action('saveRoomDetails',async(requestId)=>{
   const account=accountSnapshot({requestId}),room=get().room;
   if(!room)throw Error(cc('roomFirst'));
   if(patch.title!==room.title||patch.areaId!==room.areaId){
    await account.api.setRoomInfo({title:patch.title.trim(),areaId:patch.areaId});
    roomChanged(account);
   }
   if(patch.announcement!==room.announcement)await account.api.setAnnouncement(patch.announcement);
   checkAccount(account);
   set(state=>({settings:{...state.settings,titleHistory:{...state.settings.titleHistory,[account.mid]:[patch.title.trim(),...(state.settings.titleHistory?.[account.mid]??[])].filter((value,index,all)=>value&&all.indexOf(value)===index).slice(0,50)}}}));
   const actual=await account.api.getRoom();checkAccount(account);set({room:actual,notice:cc('roomSaved')});
  }),
  saveAnnouncement:content=>action('saveAnnouncement',async(requestId)=>{const account=accountSnapshot({requestId});await account.api.setAnnouncement(content);checkAccount(account);await ownRoom(account);set({notice:cc('announcementSaved')});}),
  saveEditedCover:(bytes,mime,fileName,target)=>action('saveEditedCover',async(requestId)=>{const account=accountSnapshot({requestId});if(target){const room=await account.api.getRoom();checkAccount(account);if(room.roomId!==target.roomId||!room.multiCover?.hasPermission)throw Error(cc('roomFirst'));}const url=await account.api.uploadCover(bytes,mime,fileName);checkAccount(account);if(target)await account.api.setMultiCover(url,target.coverId);else await account.api.setRoomInfo({coverUrl:url});roomChanged(account);await ownRoom(account);set({covers:await account.api.getCoverHistory(),notice:cc('coverSaved')});}),
  saveCoverUrl:(url,target)=>action('saveCoverUrl',async(requestId)=>{const account=accountSnapshot({requestId});if(target){const room=await account.api.getRoom();checkAccount(account);if(room.roomId!==target.roomId||!room.multiCover?.hasPermission)throw Error(cc('roomFirst'));await account.api.setMultiCover(url,target.coverId);}else await account.api.setRoomInfo({coverUrl:url});roomChanged(account);await ownRoom(account);set({notice:cc('coverSaved')});}),
  removeMultiCover:(id,roomId)=>action('removeMultiCover',async(requestId)=>{const account=accountSnapshot({requestId}),room=await account.api.getRoom();checkAccount(account);if(room.roomId!==roomId||!room.multiCover?.hasPermission)throw Error(cc('roomFirst'));await account.api.deleteMultiCover(id);roomChanged(account);await ownRoom(account);}),
  loadSubmissions:async(page=1)=>{const requestId=crypto.randomUUID(),data={requestId,roomId:get().room?.roomId};recordOperation('live-control','loadSubmissions','started',data);try{const account=accountSnapshot(data),result=await account.api.getSubmissions(page);checkAccount(account);recordOperation('live-control','loadSubmissions','success',data);return result}catch(error){recordOperation('live-control','loadSubmissions',error instanceof CancelledRun?'cancelled':'failure',{...data,errorClass:error instanceof CancelledRun?'account-changed':'operation'});throw error}},
  loadGlobalMute:async()=>{const requestId=crypto.randomUUID(),data={requestId,roomId:get().room?.roomId};recordOperation('live-control','loadGlobalMute','started',data);try{const account=accountSnapshot(data),result=await account.api.getGlobalMute();checkAccount(account);recordOperation('live-control','loadGlobalMute','success',data);return result}catch(error){recordOperation('live-control','loadGlobalMute',error instanceof CancelledRun?'cancelled':'failure',{...data,errorClass:error instanceof CancelledRun?'account-changed':'operation'});throw error}},
  changeGlobalMute:change=>action('changeGlobalMute',async(requestId)=>{const account=accountSnapshot({requestId});await account.api.setGlobalMute(change);checkAccount(account);setRoomGlobalMute(`${account.mid}:${change.roomId}`,{...change,seconds:change.type==='off'?0:change.minute>0?change.minute*60:-1});}),
  loadManagement:async(kind,page=1)=>{const requestId=crypto.randomUUID(),data={requestId,roomId:get().room?.roomId,category:kind,page};recordOperation('live-control','management-load','started',data);try{const account=accountSnapshot(data),before=useManagementStatuses.getState().users;const result=await account.api.getRoomManagement(kind,page);checkAccount(account);syncManagementPage(`${account.mid}:${result.roomId}`,result,before);recordOperation('live-control','management-load','success',{...data,roomId:result.roomId,resultCount:result.items.length});return result}catch(error){recordOperation('live-control','management-load',error instanceof CancelledRun?'cancelled':'failure',{...data,errorClass:error instanceof CancelledRun?'account-changed':'operation'});throw error}},
  changeManagement:async(change,context={})=>{
   const data={requestId:context.requestId??crypto.randomUUID(),eventId:context.eventId,roomId:change.roomId,category:change.kind,operation:change.action},started=Date.now();
   if(get().busy){recordOperation('live-control','management-change','skipped',{...data,reason:'busy'});return false}
   recordOperation('live-control','management-change','started',data);set({error:'',errorSource:undefined});
   try{const account=accountSnapshot(data),known=get().room,room=known?.uid===account.mid?known:await account.api.getRoom();checkAccount(account);if(room.roomId!==change.roomId)throw Error(cc('roomFirst'));await account.api.changeRoomManagement(change);checkAccount(account);recordManagementChange(`${account.mid}:${change.roomId}`,change);recordOperation('live-control','management-change','success',{...data,durationMs:Date.now()-started});return true}
   catch(error){recordOperation('live-control','management-change',error instanceof CancelledRun?'cancelled':'failure',{...data,durationMs:Date.now()-started,errorClass:error instanceof CancelledRun?'account-changed':'operation'},{message:error instanceof Error?error.message:String(error)});return fail(error)}
  },
  refreshReplays:(page=1)=>action('refreshReplays',async(requestId)=>{const api=accountApi(),account=accountSnapshot({requestId});const replays=await account.api.getReplays(page);checkAccount(account);for(const replay of replays.items)replaySources.set(replay.liveKey,api);set({replays});void syncReplayMetadata(account,replays);},true),
  publishWholeReplay:(replay,dynamic=false)=>action('publishWholeReplay',async(requestId)=>{const account=accountSnapshot(),source=replayApi(replay.liveKey),api=source.withDiagnostics({requestId});const result=await api.publishWholeReplay(replay,dynamic);set({notice:cc(result==='preparing'?'wholePreparing':'wholeSubmitted')});const replays=await api.getReplays(get().replays?.page??1);checkAccount(account);for(const item of replays.items)replaySources.set(item.liveKey,source);set({replays});void syncReplayMetadata(account,replays);}),
  getPublishOptions:replay=>replayApi(replay.liveKey).getReplayPublishOptions(replay),
  publishReplay:input=>action('publishReplay',async(requestId)=>{await replayApi(input.liveKey).withDiagnostics({requestId}).publishReplay(input);set({notice:cc('clipSubmitted')});}),
  setSettings:patch=>{const previous=get().settings;set(state=>({settings:{...state.settings,...patch}}));const changedKeys=getChangedSettingPaths(previous,get().settings);if(changedKeys.length)recordOperation('live-control','setSettings','changed',{changedKeys,count:get().settings.presets.length,index:get().settings.presets.findIndex(p=>p.id===get().settings.activePresetId),batchCount:get().settings.presets.find(p=>p.id===get().settings.activePresetId)?.batches?.length??0});},
  savePreset:preset=>{const previous=get().settings;set(state=>({settings:{...state.settings,activePresetId:preset.id,presets:state.settings.presets.some(p=>p.id===preset.id)?state.settings.presets.map(p=>p.id===preset.id?preset:p):[...state.settings.presets,preset]}}));const changedKeys=getChangedSettingPaths(previous,get().settings);if(changedKeys.length)recordOperation('live-control','savePreset','changed',{changedKeys,count:get().settings.presets.length,index:get().settings.presets.findIndex(p=>p.id===get().settings.activePresetId),batchCount:get().settings.presets.find(p=>p.id===get().settings.activePresetId)?.batches?.length??0});},
  deletePreset:id=>{const previous=get().settings;set(state=>{const presets=state.settings.presets.filter(p=>p.id!==id);if(!presets.length)presets.push({...defaults.presets[0],items:[]});return {settings:{...state.settings,presets,activePresetId:state.settings.activePresetId===id?presets[0].id:state.settings.activePresetId}};});const changedKeys=getChangedSettingPaths(previous,get().settings);if(changedKeys.length)recordOperation('live-control','deletePreset','changed',{changedKeys,count:get().settings.presets.length,index:get().settings.presets.findIndex(p=>p.id===get().settings.activePresetId),batchCount:get().settings.presets.find(p=>p.id===get().settings.activePresetId)?.batches?.length??0});},
  selectPreset:id=>{const previous=get().settings;set(state=>state.settings.presets.some(p=>p.id===id)?{settings:{...state.settings,activePresetId:id}}:{});const changedKeys=getChangedSettingPaths(previous,get().settings);if(changedKeys.length)recordOperation('live-control','selectPreset','changed',{changedKeys,count:get().settings.presets.length,index:get().settings.presets.findIndex(p=>p.id===get().settings.activePresetId),batchCount:get().settings.presets.find(p=>p.id===get().settings.activePresetId)?.batches?.length??0});},
  connectObs:()=>action('connectObs',async()=>{reconnectAttempts=0;await connect();}),
  disconnectObs:()=>action('disconnectObs',async()=>{if(get().obs.streaming||get().run.status==='running')throw Error(cc('stopBeforeDisconnect'));await restoreService();await desktop.obsDisconnect();connectedSettings=undefined;set({obs:disconnected});}),
  refreshObs:async()=>{if(get().busy||syncingObs)return false;syncingObs=true;try{if(!get().obs.connected){if(!connectedSettings||reconnectAttempts>=3)return false;reconnectAttempts++;await connect(connectedSettings);}else await refreshObs();return true;}catch{return false;}finally{syncingObs=false;}},
  switchScene:name=>action('switchScene',async()=>{await desktop.obsRequest('SetCurrentProgramScene',{sceneName:name});await refreshObs();}),
  startRoom:()=>action('startRoom',requestId=>beginRoom(requestId),false,'start-live'),stopRoom:()=>action('stopRoom',async()=>{await stopRoom();if(get().stopObsUnconfirmed)set({notice:cc('roomStoppedObsUnknown')});else if(get().run.mode==='start-live')set({run:{status:'idle',steps:[]}});}),startObsStream:()=>action('startObsStream',async()=>{await pushObs();reconcileBroadcast();}),
  stopObsStream:()=>action('stopObsStream',async()=>{await boundObs();const status=await desktop.obsRequest<{outputActive:boolean}>('GetStreamStatus');if(status.outputActive){await desktop.obsRequest('StopStream');await outputStopped();}await restoreService();await refreshObs();}),
  cancelRun:()=>{abortRun?.abort();},
  loadObsTarget:(profile,collection)=>action('loadObsTarget',async()=>{if(!get().obs.connected)throw Error(cc('connectObs'));await refreshObs();if(get().obs.streaming||get().obs.recording)throw Error(cc('obsOutputActive'));await loadTarget(profile,collection);}),
  runItem:item=>action('runItem',async()=>{const entry={...structuredClone(item),enabled:true,delaySeconds:0};retryLaunch={preset:{id:'single-item',name:entry.name,items:[entry],batches:[{id:'single-item',itemIds:[entry.id],waitSeconds:0}]},obsSettings:{...get().settings.obs,enabled:false},mode:'launch'};await runLaunch(retryLaunch.preset,retryLaunch.obsSettings,'launch');}),
  runPreset:mode=>action('runPreset',async()=>{
   const selected=get().settings.presets.find(p=>p.id===get().settings.activePresetId);if(!selected)throw Error(cc('choosePreset'));
   retryLaunch={preset:structuredClone(selected),obsSettings:{...get().settings.obs},mode};await runLaunch(retryLaunch.preset,retryLaunch.obsSettings,mode);
  }),
  retryFailedLaunch:()=>action('retryFailedLaunch',async()=>{if(!retryLaunch)return;const ids=new Set(get().run.steps.filter(step=>step.status==='failed').map(step=>step.id));if(ids.size)await runLaunch(retryLaunch.preset,retryLaunch.obsSettings,retryLaunch.mode,ids);}),
  startBroadcast:()=>action('startBroadcast',async requestId=>{
   if(get().roomDraftDirty)throw Error(cc('saveBeforeStart'));
   const account=accountSnapshot(),withObs=get().settings.obs.enabled;abortRun=new AbortController();const signal=abortRun.signal,guard=()=>checkAccount(account,signal);
   const steps:LaunchStep[]=[{id:'room',label:cc('startRoom'),status:'pending'}];if(withObs)steps.push({id:'stream',label:cc('startStream'),status:'pending'});
   set({run:{status:'running',mode:'start-live',steps}});
   try{
    if(withObs){if(!get().obs.connected||!connectedSettings)throw Error(cc('connectObs'));await refreshObs();guard();if(get().obs.streaming)throw Error(cc('obsAlreadyStreaming'));}
    updateStep('room','running');await beginRoom(requestId,signal,account);updateStep('room','completed');guard();
    if(withObs){updateStep('stream','running');await pushObs(signal,account);updateStep('stream','completed');guard();}
    set(state=>({run:{...state.run,status:'completed'}}));
   }catch(error){
    if(error instanceof CancelledRun){set(state=>({notice:error.message||(get().roomStartUncertain?cc('roomStatusUnknown'):get().room?.liveStatus===1?cc('cancelledLive'):cc('cancelled')),run:{...state.run,status:'cancelled',steps:state.run.steps.map(step=>step.status==='pending'||step.status==='running'?{...step,status:'cancelled'}:step)}}));return;}
    set(state=>({run:{...state.run,status:'failed',error:error instanceof Error?error.message:String(error),steps:state.run.steps.map(step=>step.status==='running'?{...step,status:'failed',message:error instanceof Error?error.message:String(error)}:step)}}));throw error;
   }finally{abortRun=undefined;}
  },false,'start-live'),
  stopAll:()=>action('stopAll',async()=>{
   try{if(binding?.obs){await boundObs(true);const status=await desktop.obsRequest<{outputActive:boolean}>('GetStreamStatus');if(status.outputActive){await desktop.obsRequest('StopStream');await outputStopped();}await refreshObs();}}catch(error){if(binding){binding.stopObsUnconfirmed=true;saveBinding();}set({stopObsUnconfirmed:true});throw error;}
   await stopRoom();await restoreService();binding=undefined;saveBinding();set({stopObsUnconfirmed:false,run:{status:'idle',steps:[]},notice:cc('broadcastStopped')});
  }),
  downloadReplay:async(replay:LiveReplay)=>{
   if(downloadTasks.has(replay.id))return false;
   const task={abort:new AbortController(),taskId:crypto.randomUUID()};downloadTasks.set(replay.id,task);
   const requestId=task.taskId; let previousStatus:DownloadProgress['status']|undefined;
   recordOperation('live-control','replay-download','started',{requestId});
   const update=(patch:Partial<DownloadProgress>)=>{
    if(patch.status && patch.status!==previousStatus){
     recordOperation('live-control','replay-download',patch.status,{requestId,received:patch.received??get().downloads[replay.id]?.received??0,total:patch.total});
     previousStatus=patch.status;
    }
    set(state=>({downloads:{...state.downloads,[replay.id]:{...state.downloads[replay.id],...patch}}}));
   };
   let unlisten:(()=>void)|undefined;
   try{
    const api=replayApi(replay.liveKey);
    const retry=!!get().downloads[replay.id]?.filePath;
    const fileName=retry?cc('replayRetryFile',{id:replay.id,time:Date.now()}):cc('replayFile',{id:replay.id});
    const path=await save({defaultPath:await join(await downloadDir(),fileName),filters:[{name:'MP4',extensions:['mp4']}]});
    if(!path||task.abort.signal.aborted){update({status:'cancelled',received:0});return false;}
    update({status:'preparing',received:0,progress:undefined,total:undefined,message:undefined,filePath:path});
    let prepared=await api.prepareReplayDownload(replay.liveKey);
    while(prepared.status==='pending'&&!task.abort.signal.aborted){update({progress:prepared.progress,message:prepared.message});await wait(2500,task.abort.signal);if(task.abort.signal.aborted)break;prepared=await api.prepareReplayDownload(replay.liveKey);}
    if(task.abort.signal.aborted){update({status:'cancelled',progress:undefined,message:undefined});return false;}
    const urls=prepared.urls?.length?prepared.urls:prepared.url?[prepared.url]:[];
    if(prepared.status!=='ready'||!urls.length)throw Error(prepared.message||cc('replayNotReady'));
    let completedBytes=0,index=0;const segmented=urls.length>1,taskId=task.taskId;
    const partMessage=(received:number)=>segmented?cc('downloadPart',{index:index+1,count:urls.length,received}):undefined;
    unlisten=await listen<{taskId:string;received:number;total?:number;status?:DownloadProgress['status'];error?:string}>('live-control:download-progress',({payload})=>{
     if(payload.taskId!==task.taskId||task.abort.signal.aborted)return;
     const received=completedBytes+payload.received,message=partMessage(received);
     update({status:payload.status==='completed'?'downloading':payload.status||'downloading',received,total:segmented?undefined:payload.total,progress:undefined,message:payload.error?[message,payload.error].filter(Boolean).join(' · '):message});
    });
    if(task.abort.signal.aborted){update({status:'cancelled',progress:undefined,message:undefined});return false;}
    for(index=0;index<urls.length;index++){
     if(task.abort.signal.aborted){update({status:'cancelled',progress:undefined,message:undefined});return false;}
     const filePath=segmented?`${path.replace(/\.[^./\\]+$/,'')}-${String(index+1).padStart(2,'0')}.mp4`:path;
     task.taskId=segmented?`${taskId}-${index+1}`:taskId;
     update({status:'downloading',received:completedBytes,total:undefined,progress:undefined,message:partMessage(completedBytes),filePath});
     const result=await desktop.downloadReplayFile(urls[index],filePath,task.taskId);
     recordOperation('live-control','replay-download-part','completed',{requestId,index:index+1,total:urls.length,bytes:result.bytes});
     completedBytes+=result.bytes;update({received:completedBytes,message:partMessage(completedBytes)});
    }
    update({status:'completed',received:completedBytes,total:completedBytes,progress:100});return true;
   }catch(error){if(task.abort.signal.aborted){update({status:'cancelled',progress:undefined,message:undefined});return false;}update({status:'failed',progress:undefined,message:error instanceof Error?error.message:String(error)});return false;}finally{unlisten?.();downloadTasks.delete(replay.id);}
  },
  cancelDownload:async id=>{const task=downloadTasks.get(id);if(!task)return false;task.abort.abort();set(state=>({downloads:{...state.downloads,[id]:{...state.downloads[id],status:'cancelled',progress:undefined,message:undefined,received:state.downloads[id]?.received||0}}}));try{await desktop.cancelReplayDownload(task.taskId);return true;}catch(error){return fail(error);}},
 };
},{name:'bb-colive-live-control',partialize:state=>({settings:state.settings})}));
useSession.subscribe((current,previous)=>{
 if(current.session?.mid===previous.session?.mid)return;
 pendingVerification=undefined;
 const state=useLiveControlStore.getState();
 if(state.qrCode||state.verificationUrl)state.clearFeedback();
});
