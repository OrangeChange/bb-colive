import {useEffect,useState,useMemo} from 'react'
import {useLiveControlStore} from '../controller'
import {useSession} from '../../stores/session'
import {useManagementStatuses,loadAdminStatuses,expireManagementStatuses} from '../userManagementState'
export function useUserManagementStatus(enabled:boolean,roomId:number,uid:string,isAdmin?:boolean){
 const mid=useSession(v=>v.session?.mid),[error,setError]=useState(''),[revision,setRevision]=useState(0),key=`${mid}:${roomId}`
 const known=useManagementStatuses(s=>s.users[`${key}:${uid}`]),admins=useManagementStatuses(s=>s.admins[key])
 useEffect(()=>{if(!enabled)return;let active=true;expireManagementStatuses();setError('');void loadAdminStatuses(key,roomId,useLiveControlStore.getState().loadManagement,revision>0).catch(e=>{if(active)setError(e instanceof Error?e.message:String(e))});return()=>{active=false}},[enabled,key,roomId,revision])
 const statuses=useMemo(()=>({admins:known?.admins??(admins?admins.includes(uid):isAdmin??false),...known}),[known,admins,uid,isAdmin])
 return {statuses,error,reload:()=>setRevision(v=>v+1)}
}
