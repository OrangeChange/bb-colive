import {recordOperation} from '../diagnostics/operationDiagnostics'
import {create} from 'zustand'
import {MsgType,type DanmakuEvent} from '../protocol/types'
import type {ManagementKind,ManagementPage,ManagementItem,ManagementChange,GlobalMute,GlobalMuteType} from './management'
import {parseRoomLockExpiry} from '../protocol/roomLock'
type Statuses=Partial<Record<ManagementKind,boolean>>&{mutedUntil?:number;mutedSession?:boolean}
const empty:Statuses={}
export const useManagementStatuses=create<{users:Record<string,Statuses>;admins:Record<string,string[]>;globals:Record<string,{value:GlobalMute;until:number}>;globalRefresh:Record<string,number>}>(()=>({users:{},admins:{},globals:{},globalRefresh:{}}))
const adminLoads=new Map<string,{until:number;promise?:Promise<void>}>()
export function getManagementStatuses(key:string,uid:string){return useManagementStatuses.getState().users[`${key}:${uid}`]??empty}
export function setManagementStatus(key:string,uid:string,kind:ManagementKind,value:boolean,mute?:{mutedUntil?:number;mutedSession?:boolean}){useManagementStatuses.setState(s=>({users:{...s.users,[`${key}:${uid}`]:{...s.users[`${key}:${uid}`],[kind]:value,...(kind==='muted'?{mutedUntil:undefined,mutedSession:false,...mute}:{})}}}));expireManagementStatuses()}
export async function loadAdminStatuses(key:string,roomId:number,load:(kind:ManagementKind,page:number)=>Promise<ManagementPage>,refresh=false){
 const cached=adminLoads.get(key);if(cached?.promise){recordOperation('live-control','admin-cache','shared',{roomId,cacheHit:true});return cached.promise}if(!refresh&&cached&&cached.until>Date.now()){recordOperation('live-control','admin-cache','hit',{roomId,cacheHit:true});return}
 recordOperation('live-control','admin-cache','started',{roomId,cacheHit:false})
 const before=useManagementStatuses.getState().users
 const promise=(async()=>{const ids=new Set<string>();let page=1,pages=1;do{const data=await load('admins',page);if(data.roomId!==roomId){recordOperation('live-control','admin-cache','ignored',{roomId,reason:'room-changed'});return;}for(const item of data.items)if(item.uid)ids.add(item.uid);pages=data.pages;page++}while(page<=pages)
 useManagementStatuses.setState(s=>{const users={...s.users};for(const id of Object.keys(users)){if(id.startsWith(key+':')&&users[id]===before[id])users[id]={...users[id],admins:ids.has(id.slice(key.length+1))}}for(const uid of ids){const id=key+':'+uid;if(users[id]===before[id]||!users[id])users[id]={...users[id],admins:true}}return{users,admins:{...s.admins,[key]:[...ids]}}})
 adminLoads.set(key,{until:Date.now()+30000});recordOperation('live-control','admin-cache','applied',{roomId,count:ids.size})})()
 adminLoads.set(key,{until:0,promise});try{await promise}catch(e){adminLoads.delete(key);recordOperation('live-control','admin-cache','failure',{roomId,errorClass:'refresh',hasData:!!useManagementStatuses.getState().admins[key]});throw e}
}
export function observeManagementEvent(mid:string|undefined,event:DanmakuEvent){
 if(!mid||event.roomId<=0||event.id?.startsWith('debug-'))return
 const key=`${mid}:${event.roomId}`,uid=event.user?.uid
 const tracked=event.msgType===MsgType.LiveEnd||event.msgType===MsgType.RoomSilent&&!!event.roomSilent||event.msgType===MsgType.RoomBlock&&!!uid||event.msgType===MsgType.AdminChange&&(event.adminAction==='list'?Array.isArray((event.raw as {uids?:number[]}|undefined)?.uids):!!uid);if(tracked)recordOperation('live-control','management-notification','received',{roomId:event.roomId,eventId:event.reactKey??event.id,msgType:event.msgType})
 if(event.msgType===MsgType.AdminChange){if(event.adminAction==='list'){const ids=(event.raw as {uids?:number[]}|undefined)?.uids;if(ids){const set=new Set(ids.map(String));useManagementStatuses.setState(s=>{const users={...s.users};for(const id of Object.keys(users))if(id.startsWith(key+':'))users[id]={...users[id],admins:set.has(id.slice(key.length+1))};for(const id of set)users[key+':'+id]={...users[key+':'+id],admins:true};return{users,admins:{...s.admins,[key]:[...set]}}});adminLoads.set(key,{until:Date.now()+30000})}}else if(uid)setManagementStatus(key,uid,'admins',event.adminAction==='appoint')}
 else if(event.msgType===MsgType.RoomBlock&&uid)setManagementStatus(key,uid,'muted',true,{mutedUntil:parseRoomLockExpiry(event.roomBlock?.expiresAt),mutedSession:event.roomBlock?.validPeriod?.includes('本场')})
 else if(event.msgType===MsgType.LiveEnd){useManagementStatuses.setState(s=>{const users={...s.users};for(const id of Object.keys(users))if(id.startsWith(key+':')&&users[id].mutedSession)users[id]={...users[id],muted:false,mutedSession:false,mutedUntil:undefined};return{users}})}
 else if(event.msgType===MsgType.RoomSilent&&event.roomSilent){const value=event.roomSilent;if(value.action==='off')setRoomGlobalMute(key,{roomId:event.roomId,type:'off',level:1,minute:0,seconds:0});else if(value.type&&['all','follow','wealth','medal','member','level'].includes(value.type)&&value.second!==undefined&&value.level!==undefined)setRoomGlobalMute(key,{roomId:event.roomId,type:value.second===0?'off':value.type as GlobalMuteType,level:value.level,minute:0,seconds:value.second});else useManagementStatuses.setState(s=>({globalRefresh:{...s.globalRefresh,[key]:(s.globalRefresh[key]??0)+1}}))}
 else if(uid&&event.msgType===MsgType.Danmu){const known=getManagementStatuses(key,uid);if(known.muted||known.blocked||event.user?.isAdmin&&!known.admins)recordOperation('live-control','management-speaking-state','applied',{roomId:event.roomId,eventId:event.reactKey??event.id});if(known.muted)setManagementStatus(key,uid,'muted',false);if(known.blocked)setManagementStatus(key,uid,'blocked',false);if(event.user?.isAdmin)setManagementStatus(key,uid,'admins',true)}
 if(tracked)recordOperation('live-control','management-notification',event.msgType===MsgType.RoomSilent&&event.roomSilent?.action!=='off'&&(!event.roomSilent?.type||!['all','follow','wealth','medal','member','level'].includes(event.roomSilent.type)||event.roomSilent.second===undefined||event.roomSilent.level===undefined)?'refresh-required':'applied',{roomId:event.roomId,eventId:event.reactKey??event.id,msgType:event.msgType})
}

export function recordManagementChange(key:string,change:ManagementChange){
 if(!change.uid)return
 const add=change.action!=='remove',hours=change.hours??0
 setManagementStatus(key,change.uid,change.kind,add,change.kind==='muted'&&add?{mutedSession:hours===0,mutedUntil:hours>0?Date.now()+hours*3600000:undefined}:undefined)
}
let expiryTimer:ReturnType<typeof setTimeout>|undefined
export function expireManagementStatuses(now=Date.now()){
 const state=useManagementStatuses.getState(),users={...state.users},globals={...state.globals};let changed=false
 for(const [id,value] of Object.entries(users))if(value.muted&&value.mutedUntil&&value.mutedUntil<=now){users[id]={...value,muted:false,mutedUntil:undefined};changed=true}
 for(const [key,value] of Object.entries(globals))if(value.until>0&&value.until<=now){globals[key]={value:{...value.value,type:'off',seconds:0},until:0};changed=true}
 if(changed){useManagementStatuses.setState({users,globals});const rooms=new Set<number>();for(const [id,value] of Object.entries(state.users))if(value.muted&&!users[id]?.muted)rooms.add(Number(id.split(':')[1]));for(const [key,value] of Object.entries(state.globals))if(value.value.type!=='off'&&globals[key]?.value.type==='off')rooms.add(value.value.roomId);for(const roomId of rooms)recordOperation('live-control','management-expiry','applied',{roomId,count:Object.entries(state.users).filter(([id,v])=>Number(id.split(':')[1])===roomId&&v.muted&&!users[id]?.muted).length})}
}
function scheduleExpiry(){
 if(expiryTimer!==undefined)clearTimeout(expiryTimer)
 const {users,globals}=useManagementStatuses.getState(),times=[...Object.values(users).filter(v=>v.muted).map(v=>v.mutedUntil??0),...Object.values(globals).map(v=>v.until)].filter(v=>v>0)
 expiryTimer=times.length?setTimeout(()=>{expiryTimer=undefined;expireManagementStatuses();scheduleExpiry()},Math.min(2147483647,Math.max(0,Math.min(...times)-Date.now()))):undefined
}
useManagementStatuses.subscribe(scheduleExpiry)
export function setRoomGlobalMute(key:string,value:GlobalMute){useManagementStatuses.setState(s=>({globals:{...s.globals,[key]:{value,until:value.type!=='off'&&value.seconds>0?Date.now()+value.seconds*1000:0}}}));expireManagementStatuses()}
const managementPages=new Map<string,{pages:Map<number,ManagementItem[]>;before:Record<string,Statuses>}>()
export function syncManagementPage(key:string,page:ManagementPage,before=useManagementStatuses.getState().users){
 if(page.kind==='keywords')return
 let ignored=0
 const id=key+':'+page.kind,cycle=page.page===1?{pages:new Map<number,ManagementItem[]>(),before}:managementPages.get(id)??{pages:new Map<number,ManagementItem[]>(),before},pages=cycle.pages;pages.set(page.page,page.items);managementPages.set(id,cycle)
 const complete=Array.from({length:page.pages},(_,i)=>i+1).every(n=>pages.has(n)),items=complete?[...pages.values()].flat():page.items,ids=new Set(items.map(v=>v.uid).filter(Boolean))
 useManagementStatuses.setState(s=>{const users={...s.users};if(complete)for(const name of Object.keys(users))if(name.startsWith(key+':')&&!ids.has(name.slice(key.length+1))&&users[name]===cycle.before[name])users[name]={...users[name],[page.kind]:false,...(page.kind==='muted'?{mutedUntil:undefined,mutedSession:false}:{})}
 for(const item of items)if(item.uid&&users[key+':'+item.uid]!==cycle.before[key+':'+item.uid])ignored++;else if(item.uid)users[key+':'+item.uid]={...users[key+':'+item.uid],[page.kind]:true,...(page.kind==='muted'?{mutedUntil:parseRoomLockExpiry(item.expires),mutedSession:item.muteType===2}:{})}
 return {users,...(complete&&page.kind==='admins'?{admins:{...s.admins,[key]:[...ids] as string[]}}:{})}})
 recordOperation('live-control','management-list-sync','applied',{roomId:page.roomId,category:page.kind,page:page.page,complete,count:items.length,skipped:ignored});
 expireManagementStatuses()
}

export function managementDiagnosticSnapshot(roomId?:number){
 const state=useManagementStatuses.getState(),suffix=roomId?`:${roomId}`:undefined;
 const users=Object.entries(state.users).filter(([key])=>!suffix||key.slice(0,key.lastIndexOf(':')).endsWith(suffix)).map(([,value])=>value);
 const globals=Object.entries(state.globals).filter(([key])=>!suffix||key.endsWith(suffix)).map(([,value])=>value);
 return {knownCount:users.length,adminCount:users.filter(v=>v.admins).length,mutedCount:users.filter(v=>v.muted).length,blockedCount:users.filter(v=>v.blocked).length,sessionMuteCount:users.filter(v=>v.mutedSession&&v.muted).length,globalMuteTypes:globals.map(v=>v.value.type),adminCacheCount:[...adminLoads.keys()].filter(key=>!suffix||key.endsWith(suffix)).length,pendingAdminLoads:[...adminLoads.entries()].filter(([key,v])=>(!suffix||key.endsWith(suffix))&&v.promise).length};
}
