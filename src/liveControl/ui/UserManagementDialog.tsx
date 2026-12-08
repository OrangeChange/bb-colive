import {useEffect,useState} from 'react'
import {useLiveControlStore} from '../controller'
import {useSession} from '../../stores/session'
import type {ManagementKind} from '../management'
import {lc} from '../messages'

export function useUserManagementStatus(enabled:boolean,roomId:number,uid:string){
 const mid=useSession(v=>v.session?.mid),[state,setState]=useState<{key:string;statuses?:Partial<Record<ManagementKind,boolean>>;error?:string}>(),[revision,setRevision]=useState(0)
 const key=`${mid}:${roomId}:${uid}:${revision}`
 useEffect(()=>{if(!enabled)return;let active=true;setState({key});void(async()=>{try{const entries=await Promise.all((['admins','muted','blocked'] as const).map(async kind=>{let page=1;while(active){const data=await useLiveControlStore.getState().loadManagement(kind,page);if(data.roomId!==roomId)throw Error(lc('managementRoomChanged'));if(data.items.some(v=>v.uid===uid))return [kind,true] as const;if(page>=data.pages)return [kind,false] as const;page++}return [kind,false] as const}));if(active)setState({key,statuses:Object.fromEntries(entries)})}catch(e){if(active)setState({key,error:String(e)})}})();return()=>{active=false}},[enabled,key,roomId,uid])
 return {statuses:state?.key===key?state.statuses:undefined,error:state?.key===key?state.error:undefined,reload:()=>setRevision(v=>v+1)}
}
