import {create} from 'zustand'
import {MsgType,type DanmakuEvent} from '../protocol/types'
import type {ManagementKind,ManagementPage} from './management'
type Statuses=Partial<Record<ManagementKind,boolean>>
const empty:Statuses={}
export const useManagementStatuses=create<{users:Record<string,Statuses>;admins:Record<string,string[]>}>(()=>({users:{},admins:{}}))
const adminLoads=new Map<string,{until:number;promise?:Promise<void>}>()
export function getManagementStatuses(key:string,uid:string){return useManagementStatuses.getState().users[`${key}:${uid}`]??empty}
export function setManagementStatus(key:string,uid:string,kind:ManagementKind,value:boolean){useManagementStatuses.setState(s=>({users:{...s.users,[`${key}:${uid}`]:{...s.users[`${key}:${uid}`],[kind]:value}}}))}
export async function loadAdminStatuses(key:string,roomId:number,load:(kind:ManagementKind,page:number)=>Promise<ManagementPage>,refresh=false){
 const cached=adminLoads.get(key);if(cached?.promise)return cached.promise;if(!refresh&&cached&&cached.until>Date.now())return
 const before=useManagementStatuses.getState().users
 const promise=(async()=>{const ids=new Set<string>();let page=1,pages=1;do{const data=await load('admins',page);if(data.roomId!==roomId)return;for(const item of data.items)if(item.uid)ids.add(item.uid);pages=data.pages;page++}while(page<=pages)
 useManagementStatuses.setState(s=>{const users={...s.users};for(const id of Object.keys(users)){if(id.startsWith(key+':')&&users[id]===before[id])users[id]={...users[id],admins:ids.has(id.slice(key.length+1))}}for(const uid of ids){const id=key+':'+uid;if(users[id]===before[id]||!users[id])users[id]={...users[id],admins:true}}return{users,admins:{...s.admins,[key]:[...ids]}}})
 adminLoads.set(key,{until:Date.now()+30000})})()
 adminLoads.set(key,{until:0,promise});try{await promise}catch(e){adminLoads.delete(key);throw e}
}
export function observeManagementEvent(mid:string|undefined,event:DanmakuEvent){
 if(!mid||event.roomId<=0||event.id?.startsWith('debug-'))return
 const key=`${mid}:${event.roomId}`,uid=event.user?.uid
 if(event.msgType===MsgType.AdminChange){if(event.adminAction==='list'){const ids=(event.raw as {uids?:number[]}|undefined)?.uids;if(ids){const set=new Set(ids.map(String));useManagementStatuses.setState(s=>{const users={...s.users};for(const id of Object.keys(users))if(id.startsWith(key+':'))users[id]={...users[id],admins:set.has(id.slice(key.length+1))};for(const id of set)users[key+':'+id]={...users[key+':'+id],admins:true};return{users,admins:{...s.admins,[key]:[...set]}}});adminLoads.set(key,{until:Date.now()+30000})}}else if(uid)setManagementStatus(key,uid,'admins',event.adminAction==='appoint')}
 else if(event.msgType===MsgType.RoomBlock&&uid)setManagementStatus(key,uid,'muted',true)
 else if(uid&&event.msgType===MsgType.Danmu){const known=getManagementStatuses(key,uid);if(known.muted)setManagementStatus(key,uid,'muted',false);if(known.blocked)setManagementStatus(key,uid,'blocked',false);if(event.user?.isAdmin)setManagementStatus(key,uid,'admins',true)}
}
