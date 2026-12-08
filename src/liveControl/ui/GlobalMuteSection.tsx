import {recordOperation} from '../../diagnostics/operationDiagnostics';
import {useManagementStatuses,setRoomGlobalMute,expireManagementStatuses} from '../userManagementState'
import {useEffect,useState} from 'react'
import {RefreshCw} from 'lucide-react'
import {Button} from '../../components/shadcn/button'
import {Input} from '../../components/shadcn/input'
import {UiSelect} from '../../components/ui/Select'
import {useLiveControlStore} from '../controller'
import {useSession} from '../../stores/session'
import type {GlobalMuteType} from '../management'
import {lc} from '../messages'
import {ManagementError,managementErrorMessage} from './primitives'
import {formatUiDateTime} from '../../i18n/format'
export function GlobalMuteSection({active,roomId}:{active:boolean;roomId:number}){
 const s=useLiveControlStore(),mid=useSession(v=>v.session?.mid),[type,setType]=useState<GlobalMuteType>('all'),[level,setLevel]=useState('1'),[loading,setLoading]=useState(false),[error,setError]=useState(''),[revision,setRevision]=useState(0)
 const key=`${mid}:${roomId}`,shared=useManagementStatuses(v=>v.globals[key]),remoteRevision=useManagementStatuses(v=>v.globalRefresh[key]??0),state=shared?.value,until=shared?.until??0
 useEffect(()=>{if(!active)return;let current=true;const before=useManagementStatuses.getState().globals[key];setLoading(true);setError('');void s.loadGlobalMute().then(value=>{if(!current){recordOperation('live-control','global-mute-sync','ignored',{roomId,reason:'view-changed'});return}if(value.roomId!==roomId)throw Error(lc('managementRoomChanged'));if(useManagementStatuses.getState().globals[key]===before){setRoomGlobalMute(key,value);recordOperation('live-control','global-mute-sync','applied',{roomId,type:value.type})}else recordOperation('live-control','global-mute-sync','ignored',{roomId,reason:'newer-state'})}).catch(e=>{if(current)setError(managementErrorMessage(e))}).finally(()=>{if(current)setLoading(false)});return()=>{current=false}},[active,roomId,mid,revision,remoteRevision])
 useEffect(()=>{if(!shared)return;setError('');if(shared.value.type!=='off'){setType(shared.value.type);setLevel(String(shared.value.level))}},[shared])
 useEffect(()=>{if(!active)return;const refresh=()=>{expireManagementStatuses();setRevision(v=>v+1)};window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh)},[active])
 const on=state&&state.type!=='off',graded=['wealth','medal','level'].includes(type),max=type==='wealth'?80:type==='medal'?120:60,valid=!graded||Number.isInteger(Number(level))&&Number(level)>=1&&Number(level)<=max,locked=loading||s.busy
 const submit=async()=>{if(!state)return;const ok=await s.changeGlobalMute({roomId,type:on?'off':type,level:on||!graded?1:Number(level),minute:0});if(ok){useLiveControlStore.setState({notice:lc('managementDone')});setRevision(v=>v+1)}}
 return <div className="lc-global-mute"><div className="lc-global-mute-heading"><h3>{lc('globalMute')}</h3>{state&&<span className="lc-muted">{lc(on?'globalMuteOn':'globalMuteOff')}{on&&until>0?` · ${lc('restrictionUntil',{time:formatUiDateTime(until)})}`:''}</span>}</div>{error?<ManagementError message={error} onRetry={()=>setRevision(v=>v+1)}/>:!state?<p className="lc-muted">{lc('loading')}</p>:<div className="lc-global-mute-controls"><UiSelect className="lc-global-mute-scope" ariaLabel={lc('muteScope')} value={type} onValueChange={v=>{setType(v as GlobalMuteType);setLevel('1')}} disabled={locked||!!on} options={(['all','follow','wealth','medal','member',...(type==='level'?['level'] as const:[])] as const).map(value=>({value,label:lc(('globalMute'+value) as 'globalMuteall')}))}/>{graded&&<Input className="lc-global-mute-level" aria-label={lc('muteLevel')} type="number" min={1} max={max} value={level} onChange={e=>setLevel(e.target.value)} disabled={locked||!!on}/>}<Button variant={on?'outline':'default'} disabled={locked||!valid} onClick={()=>void submit()}>{lc(on?'disableGlobalMute':'enableGlobalMute')}</Button></div>}<Button className="lc-global-mute-refresh" variant="ghost" size="icon-sm" aria-label={lc('refresh')} disabled={locked} onClick={()=>setRevision(v=>v+1)}><RefreshCw/></Button></div>
}
