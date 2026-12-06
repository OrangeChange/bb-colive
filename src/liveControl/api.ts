import {ac,platformApiText} from './apiMessages';
import {fetch} from '@tauri-apps/plugin-http';
import {md5} from 'js-md5';
import {recordOperation} from '../diagnostics/operationDiagnostics';
import type {LiveControlApi,LiveRoom,LiveReplay,ReplayDownloadState,ReplayPublishOptions} from './types';

const LIVE='https://api.live.bilibili.com';
const ANCHOR='/xlive/app-blink/v1/anchorVideo/';
type Data=Record<string,any>;
const client={platform:'pc_link',mobi_app:'pc_link',build:'11311',version:'8.15.0.11311'};
export class LiveControlApiError extends Error {
 constructor(message:string,public code:number,public verificationUrl?:string,public qrCode?:string){super(message);this.name='LiveControlApiError'}
}
function sign(fields:Record<string,string>):Record<string,string>{
 const values={access_key:'',...client,appkey:'aae92bc66f3edfab',ts:String(Math.floor(Date.now()/1000)),...fields};
 const query=new URLSearchParams(Object.entries(values).sort(([a],[b])=>a.localeCompare(b))).toString();
 return {...values,sign:md5(query+'af125a0d5279fd576c1b4418a3e8276d')};
}
function replayItem(item:Data,allowed:boolean,wholeAllowed:boolean):LiveReplay {
 const video=item.video_info??{},alarm=item.alarm_info??{};
 const wholePublishReason=alarm.is_ban_publish?ac('publishBanned'):!wholeAllowed?ac('wholeUnavailable'):Number(video.replay_status)===10?ac('wholeAlreadySubmitted'):(![2,8,30].includes(Number(video.replay_status))||Number(video.replay_status)===30&&Number(video.is_archive)===3)?ac('wholeNotReady'):undefined;
 return {id:String(item.replay_id),liveKey:String(item.live_key),roomId:Number(item.room_id),title:item.live_info?.title??'',startTime:Number(item.start_time),endTime:Number(item.end_time),duration:Number(video.duration??Math.max(0,item.end_time-item.start_time)),coverUrl:item.live_info?.cover??'',canDownload:Number(video.replay_status)>=0,canPublish:allowed&&!alarm.is_ban_publish,canPublishWhole:!wholePublishReason,wholePublishReason,reason:alarm.is_ban_publish?ac('publishBanned'):Number(video.replay_status)<0?platformApiText(alarm.message,'downloadUnavailable'):undefined,raw:item};
}
export function createLiveControlApi(session:{mid:string;cookie:string}):LiveControlApi {
 const csrf=()=>{const value=session.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('bili_jct='))?.slice(9);if(!value)throw new Error(ac('loginExpired'));return value};
 const headers={'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/149.0.0.0 Safari/537.36',origin:'https://live.bilibili.com',referer:'https://link.bilibili.com/',Cookie:session.cookie};
 async function request(path:string,fields:Record<string,string>={},method='GET',signed=false):Promise<any>{
  const started=Date.now(); const operation=path.split('?')[0].split('/').pop()||'request';
  const requestId=`live-control-${crypto.randomUUID()}`;
  recordOperation('live-control',operation,'started',{requestId});
  let httpStatus:number|undefined;
  try {
  const values=signed?sign(fields):fields;
  const body=method==='POST'?new URLSearchParams({...values,csrf:csrf(),csrf_token:csrf()}).toString():undefined;
  const url=(path.startsWith('https://')?path:LIVE+path)+(method==='GET'&&Object.keys(values).length?'?'+new URLSearchParams(values):'');
  const response=await fetch(url,{method,headers:{...headers,...(body?{'content-type':'application/x-www-form-urlencoded'}:{})},body});
  httpStatus=response.status;
  if(!response.ok)throw new Error(ac('requestHttp',{status:response.status}));
  const json=await response.json();
  if(json.code!==0)throw new LiveControlApiError(platformApiText(json.message||json.msg,'platformRejected',{code:json.code}),json.code,json.data?.face_auth_url||json.data?.url||json.data?.link,json.data?.qr||json.data?.qrcode);
  recordOperation('live-control',operation,'success',{requestId,durationMs:Date.now()-started,httpStatus:response.status,remoteCode:json.code});
  return json.data;
  } catch(error) {recordOperation('live-control',operation,'failure',{requestId,durationMs:Date.now()-started,errorClass:error instanceof LiveControlApiError?'platform':httpStatus?'http':'request',httpStatus,remoteCode:error instanceof LiveControlApiError?error.code:undefined},{message:error instanceof Error?error.message:String(error)});throw error;}
 }
 let roomId:number|undefined;
 const replays=new Map<string,LiveReplay>();
 const downloadPending=new Set<string>(),replayPages=new Map<string,number>();
 async function roomInfo():Promise<Data>{const info=await request('/xlive/app-blink/v1/room/GetInfo',{uId:session.mid},'GET',true);if(!Number(info.room_id))throw new Error(ac('noRoom'));if(info.uid&&String(info.uid)!==session.mid)throw new Error(ac('roomOwner'));roomId=Number(info.room_id);return info}
 async function ownRoomId(){return roomId??Number((await roomInfo()).room_id)}
 async function publishOptions(replay:LiveReplay):Promise<ReplayPublishOptions>{
  const rights=await request(ANCHOR+'GetUserRight');
  const raw=replay.raw as Data|undefined;
  const allowed=Boolean(rights.is_replay_edit_open)&&replay.canPublish&&!raw?.alarm_info?.is_ban_publish;
  return {allowed,reason:allowed?undefined:raw?.alarm_info?.is_ban_publish?ac('publishBanned'):ac('publishUnavailable'),officialUrl:`https://live.bilibili.com/web-cut/quick-publish.html?${new URLSearchParams({live_key:replay.liveKey,start_time:String(replay.startTime),end_time:String(replay.endTime),cover:replay.coverUrl})}`};
 }
 function downloadState(data:Data):ReplayDownloadState{
  const record=data.record??data;
  if(Number(record.status)<0)return {status:'failed',message:platformApiText(record.toast||data.info,'replayFailed')};
  const urls=data.download_url_list??[];
  if(urls.length>1&&urls.every((url:unknown)=>typeof url==='string'&&/^https?:\/\//.test(url)))return {status:'ready',urls};
  const url=urls[0];
  if(typeof url==='string'&&/^https?:\/\//.test(url))return {status:'ready',url};
  const span=Number(record.estimated_time)-Number(record.merge_time);
  const progress=span>0?Math.min(99,Math.max(0,(Number(record.current_time)-Number(record.merge_time))/span*100)):undefined;
  return {status:'pending',progress,message:platformApiText(data.info,'replayPending')};
 }
 return {
  async getRoom():Promise<LiveRoom>{
   const info=await roomInfo();
   const [pre,news]=await Promise.all([request('/xlive/app-blink/v1/preLive/PreLive',{...client,cover:'true',title:'true'}),request('/xlive/app-blink/v1/index/getRoomNews',{room_id:String(info.room_id),uid:session.mid})]);
   return {roomId:Number(info.room_id),uid:session.mid,name:info.uname??'',title:pre.title??info.title??'',areaId:Number(info.area_v2_id),parentAreaId:Number(info.parent_id??info.parent_area_id)||undefined,areaName:info.area_v2_name,parentAreaName:info.parent_name,coverUrl:pre.cover?.url??info.user_cover??'',coverStatus:pre.cover?.auditStatus,coverReason:pre.cover?.auditReason,announcement:news.content??'',liveStatus:Number(info.live_status)};
  },
  async getAreas(){const data=await request('/xlive/app-blink/v1/preLive/GetAreaListForLive',client);return (data.area_v1_info??[]).flatMap((parent:Data)=>(parent.list??[]).map((area:Data)=>({id:Number(area.id),parentId:Number(parent.id),name:area.name,parentName:parent.name})))},
  async getCoverHistory(){const data=await request('/xlive/app-blink/v1/preLive/GetCoverHistory',{platform:'web',build:'1'});return (data.cover_history??[]).filter((item:Data)=>item.cover_url).map((item:Data)=>({id:String(item.cover_id),url:item.cover_url}))},
  async setRoomInfo(patch){
   const id=String(await ownRoomId());
   if(patch.title!==undefined||patch.areaId!==undefined)await request('/room/v1/Room/update',{room_id:id,...(patch.title!==undefined?{title:patch.title}:{}),...(patch.areaId!==undefined?{area_id:String(patch.areaId)}:{})},'POST');
   if(patch.coverUrl!==undefined)await request('/xlive/app-blink/v1/preLive/UpdatePreLiveInfo',{...client,room_id:id,cover:patch.coverUrl,liveDirectionType:'1'},'POST');
  },
  async getAnnouncement(){const data=await request('/xlive/app-blink/v1/index/getRoomNews',{room_id:String(await ownRoomId()),uid:session.mid});return data.content??''},
  async setAnnouncement(content){await request('/xlive/app-blink/v1/index/updateRoomNews',{room_id:String(await ownRoomId()),uid:session.mid,content},'POST')},
  async uploadCover(bytes,mime,fileName){
   const form=new FormData();form.append('bucket','live');form.append('dir','new_room_cover');form.append('file',new Blob([new Uint8Array(bytes)],{type:mime}),fileName);
   const response=await fetch('https://api.bilibili.com/x/upload/web/image?csrf='+encodeURIComponent(csrf()),{method:'POST',headers,body:form});
   if(!response.ok)throw new Error(ac('uploadHttp',{status:response.status}));const json=await response.json();if(json.code!==0)throw new LiveControlApiError(platformApiText(json.message,'uploadFailed'),json.code);if(!json.data?.location)throw new Error(ac('noCoverUrl'));return json.data.location;
  },
  async startLive(areaId){const data=await request('/room/v1/Room/startLive',{room_id:String(await ownRoomId()),area_v2:String(areaId),type:'2',csrf:csrf(),csrf_token:csrf()},'POST',true);if(data.need_face_auth)throw new LiveControlApiError(ac('verification'),60024,data.face_auth_url||data.url,data.qr);const completeStream=(item:Data|undefined)=>typeof item?.addr==='string'&&item.addr.trim()&&typeof item.code==='string'&&item.code.trim();const stream=completeStream(data.rtmp)?data.rtmp:data.protocols?.find((item:Data)=>item.protocol==='rtmp'&&completeStream(item));if(!stream?.addr||!stream.code)throw new Error(ac('noStreamUrl'));return {server:stream.addr,key:stream.code,protocol:'rtmp'}},
  async stopLive(){await request('/room/v1/Room/stopLive',{room_id:String(await ownRoomId())},'POST',true)},
  async getReplays(page){const [data,rights]=await Promise.all([request(ANCHOR+'AnchorGetReplayList',{page:String(page),page_size:'30'}),request(ANCHOR+'GetUserRight')]);const allowed=Boolean(rights.is_replay_edit_open)&&Boolean(data.can_edit);const items=(data.replay_info??[]).map((item:Data)=>replayItem(item,allowed,Boolean(data.archive_flag)));for(const item of items){replays.set(item.liveKey,item);replayPages.set(item.liveKey,page)}return {items,page,total:Number(data.pagination?.total??0),canPublish:allowed,reason:allowed?undefined:ac('publishUnavailable')}},
  async publishWholeReplay(replay,dynamic=false){const page=replayPages.get(replay.liveKey);if(!page)throw new Error(ac('refreshReplays'));const data=await request(ANCHOR+'AnchorGetReplayList',{page:String(page),page_size:'30'});const raw=(data.replay_info??[]).find((item:Data)=>String(item.live_key)===replay.liveKey&&String(item.replay_id)===replay.id);if(!raw)throw new Error(ac('refreshReplays'));const current=replayItem(raw,false,Boolean(data.archive_flag));if(!current.canPublishWhole)throw new Error(current.wholePublishReason);const result=await request(ANCHOR+'AnchorVideoPublish',{record_id:current.id,live_key:current.liveKey,dynamic:dynamic?'1':'0'},'POST');if(result.code&&Number(result.code)!==0)throw new Error(platformApiText(result.message,'wholeFailed'));const status=Number(result.record?.status);if(status===8)return 'preparing';if(status===10)return 'submitted';throw new Error(platformApiText(result.record?.toast,'wholeFailed'));},
  async prepareReplayDownload(liveKey){const replay=replays.get(liveKey);if(!replay)throw new Error(ac('refreshReplays'));if(!replay.canDownload)return {status:'failed',message:replay.reason||ac('downloadUnavailable')};
   if(downloadPending.has(liveKey)){const status=await request(ANCHOR+'GetAnchorVideoUidRecord',{records:replay.id},'POST');const record=status.list?.find((item:Data)=>String(item.record_id)===replay.id);if(record&&Number(record.status)<0){downloadPending.delete(liveKey);return downloadState({record})}if(record&&![10,30].includes(Number(record.status)))return downloadState({record});downloadPending.delete(liveKey)}
   const state=downloadState(await request(ANCHOR+'AnchorVideoDownload',{record_id:replay.id,live_key:liveKey},'POST'));if(state.status==='pending')downloadPending.add(liveKey);return state;
  },
  getReplayPublishOptions:publishOptions,
  async publishReplay(input){const replay=replays.get(input.liveKey);if(!replay)throw new Error(ac('refreshReplays'));const options=await publishOptions(replay);if(!options.allowed)throw new Error(options.reason);if(input.description.trim()||input.tags.length)throw new Error(ac('unsupportedMetadata'));if(input.startTime<replay.startTime||input.endTime>replay.endTime||input.endTime<=input.startTime)throw new Error(ac('invalidRange'));return request(ANCHOR+'AnchorPublishVideoSlice',{live_key:input.liveKey,start_ts:String(input.startTime),end_ts:String(input.endTime),av_title:input.title,av_cover:input.coverUrl??replay.coverUrl,av_highlight:'0',with_subtitle:'0',with_danmaku:'0',with_reserve:'0',av_speed:'1x'},'POST')},
 };
}
