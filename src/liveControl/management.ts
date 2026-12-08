import {lc} from './messages'
export type ManagementKind='admins'|'muted'|'blocked'|'keywords'
export interface ManagementItem {uid?:string;name:string;keyword?:string;adminLevel?:number;expires?:string;time?:string;operator?:string;muteType?:number}
export interface ManagementPage {roomId:number;kind:ManagementKind;items:ManagementItem[];page:number;pages:number;total?:number;limit?:number}
export interface ManagementChange {roomId:number;kind:ManagementKind;action:'add'|'remove'|'replace';uid?:string;keyword?:string;previousKeyword?:string;hours?:number;adminLevel?:number}
export type GlobalMuteType='off'|'all'|'follow'|'wealth'|'medal'|'member'|'level'
export interface GlobalMute {roomId:number;type:GlobalMuteType;level:number;minute:number;seconds:number}
export type GlobalMuteChange=Omit<GlobalMute,'seconds'>
export interface MultiCover {hasPermission:boolean;tips:string;covers:{id:string;url:string;status?:number;reason?:string}[]}
export interface CoverTarget {roomId:number;coverId?:string}
export type LiveRequest=(path:string,fields?:Record<string,string>,method?:string,signed?:boolean)=>Promise<any>

export function roomManagementApi(request:LiveRequest,ownRoomId:()=>Promise<number>,mid:string){
 return {
  async getGlobalMute():Promise<GlobalMute>{
   const roomId=await ownRoomId(),data=await request('/xlive/web-room/v1/banned/GetRoomSilent',{room_id:String(roomId)});
   const type=!data.type||data.second===0?'off':data.type;
   if(!['off','all','follow','wealth','medal','member','level'].includes(type))throw Error(lc('globalMuteUnknown'));
   return {roomId,type,level:Number(data.level??1),minute:Number(data.minute??0),seconds:Number(data.second??0)};
  },
  async setGlobalMute(change:GlobalMuteChange){
   const roomId=await ownRoomId();if(roomId!==change.roomId)throw Error(lc('managementRoomChanged'));
   const max=change.type==='wealth'?80:change.type==='medal'?120:change.type==='level'?60:1;
   if(!['off','all','follow','wealth','medal','member','level'].includes(change.type)||!Number.isInteger(change.level)||change.level<1||change.level>max||!Number.isInteger(change.minute)||change.minute<0)throw Error(lc('invalidGlobalMute'));
   await request('/xlive/web-room/v1/banned/RoomSilent',{room_id:String(roomId),type:change.type,level:String(change.type==='off'?1:change.level),minute:String(change.type==='off'?0:change.minute)},'POST');
  },
  async getRoomManagement(kind:ManagementKind,page=1):Promise<ManagementPage>{
   const roomId=await ownRoomId(),room_id=String(roomId);let data:any;
   if(kind==='admins')data=await request('/xlive/app-ucenter/v1/roomAdmin/get_by_anchor',{page:String(page)});
   else if(kind==='muted')data=await request('/xlive/web-ucenter/v1/banned/GetSilentUserList',{room_id,ps:String(page)},'POST');
   else if(kind==='blocked')data=await request('/xlive/app-ucenter/v2/xbanned/banned/GetBlackList',{anchor_id:mid,pn:String(page),ps:'10'});
   else data=await request('/xlive/web-ucenter/v1/banned/GetShieldKeywordList',{room_id,uid:mid},'POST');
   const list=kind==='keywords'?data.keyword_list??[]:data.data??[];
   const items:ManagementItem[]=list.map((v:any)=>kind==='keywords'?{keyword:String(v.keyword),name:String(v.keyword),operator:v.name}:{uid:String(kind==='muted'?v.tuid:v.uid),name:String(kind==='muted'?v.tname??v.tuid:v.uname??v.name??v.uid),adminLevel:v.admin_level,expires:v.block_end_time,time:v.ctime??v.mtime,operator:kind==='muted'?v.name:v.operator_name,muteType:v.type});
   return {roomId,kind,items,page,pages:kind==='keywords'?1:Math.max(1,Number(data.page?.total_page??data.total_page??Math.ceil(Number(data.total??items.length)/Number(data.ps||10)))),total:data.page?.total_count??data.total,limit:kind==='keywords'?data.max_limit:kind==='admins'?data.max_room_anchors_number:undefined};
  },
  async changeRoomManagement(change:ManagementChange){
   const roomId=await ownRoomId();if(roomId!==change.roomId)throw Error(lc('managementRoomChanged'));
   const room_id=String(roomId),add=change.action!=='remove';
   if(change.kind==='keywords'){
    const keyword=change.keyword?.trim();if(!keyword||[...keyword].length>15)throw Error(lc('invalidKeyword'));
    await request('/xlive/web-ucenter/v1/banned/'+(add?'AddShieldKeyword':'DelShieldKeyword'),{room_id,keyword},'POST');if(change.action==='replace'&&change.previousKeyword&&change.previousKeyword!==keyword){try{await request('/xlive/web-ucenter/v1/banned/DelShieldKeyword',{room_id,keyword:change.previousKeyword},'POST')}catch{throw Error(lc('keywordPartial'))}}return;
   }
   const uid=change.uid;if(!uid||!/^\d+$/.test(uid)||uid==='0'||uid===mid)throw Error(lc('invalidUser'));
   if(change.kind==='admins')await request('/xlive/'+(add?'web-ucenter/v1/roomAdmin/appoint':'app-ucenter/v1/roomAdmin/dismiss'),add?{admin:uid,admin_level:String(change.adminLevel??1)}:{uid},'POST');
   else if(change.kind==='muted'){
    const hours=change.hours??0;if(!Number.isInteger(hours)||hours< -1)throw Error(lc('invalidMute'));
    await request('/xlive/web-ucenter/v1/banned/'+(add?'AddSilentUser':'DelSilentUser'),add?{room_id,tuid:uid,hour:String(hours),type:hours===0?'2':'1',mobile_app:'web'}:{room_id,tuid:uid},'POST');
   }else await request('/xlive/app-ucenter/v2/xbanned/banned/'+(add?'AddBlack':'DelBlack'),{anchor_id:mid,tuid:uid,spmid:'444.8.0.0'},'POST');
  },
  async setMultiCover(url:string,id?:string){const data=await request('/xlive/app-blink/v1/preLive/'+(id?'ReplaceMultiCover':'AddMultiCover'),{room_id:String(await ownRoomId()),cover_url:url,...(id?{cover_id:id}:{})},'POST');if(!data?.cover_id)throw Error(lc('coverResultError'))},
  async deleteMultiCover(id:string){await request('/xlive/app-blink/v1/preLive/DeleteMultiCover',{room_id:String(await ownRoomId()),cover_id:id},'POST')},
 }
}
