import {useEffect,useState} from 'react'
import {Button} from '../../components/shadcn/button'
import {useLiveControlStore} from '../controller'
import {useSession} from '../../stores/session'
import type {ManagementChange,ManagementKind} from '../management'
import {Modal} from './primitives'
import {ManagementConfirmation,managementActionLabel} from './RoomManagementSection'
import {lc} from '../messages'
export function UserManagementDialog({roomId,uid,name,onClose}:{roomId:number;uid:string;name:string;onClose:()=>void}){
 const s=useLiveControlStore(),mid=useSession(v=>v.session?.mid),[statuses,setStatuses]=useState<Partial<Record<ManagementKind,boolean>>>(),[error,setError]=useState(''),[revision,setRevision]=useState(0),[change,setChange]=useState<ManagementChange>()
 useEffect(()=>{let active=true;setStatuses(undefined);setError('');setChange(undefined);void(async()=>{try{const result:Partial<Record<ManagementKind,boolean>>={};for(const kind of ['admins','muted','blocked'] as const){let page=1,found=false;while(true){const data=await s.loadManagement(kind,page);if(data.roomId!==roomId)throw Error(lc('managementRoomChanged'));found=data.items.some(v=>v.uid===uid);if(found||page>=data.pages)break;page++;if(!active)return}result[kind]=found}if(active)setStatuses(result)}catch(e){if(active)setError(String(e))}})();return()=>{active=false}},[roomId,uid,mid,revision])
 if(change)return <ManagementConfirmation change={change} name={name} onClose={()=>setChange(undefined)} onDone={()=>setRevision(v=>v+1)}/>
 return <Modal title={lc('manageUser')} onClose={onClose}><p>{name} · UID {uid}</p>{error?<><p role="alert">{error}</p><Button variant="outline" onClick={()=>setRevision(v=>v+1)}>{lc('retry')}</Button></>:!statuses?<p className="lc-muted">{lc('loading')}</p>:<div className="lc-management-actions">{(['admins','muted','blocked'] as const).map(kind=><Button key={kind} variant="outline" disabled={s.busy} onClick={()=>setChange({roomId,uid,kind,action:statuses[kind]?'remove':'add'})}>{managementActionLabel(kind,statuses[kind])}</Button>)}</div>}</Modal>
}
