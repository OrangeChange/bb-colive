import {CheckCircle2,Clock3,CircleHelp,AlertCircle} from 'lucide-react'
import {Badge} from '../../components/shadcn/badge'
import {lc} from '../messages'
export function StatusBadge({state,label}:{state:'approved'|'pending'|'rejected'|'unknown';label?:string}){
 const Icon=state==='approved'?CheckCircle2:state==='pending'?Clock3:state==='rejected'?AlertCircle:CircleHelp
 return <Badge variant="ghost" className={`lc-status lc-status-${state}`}><Icon aria-hidden="true"/>{label??lc(state==='approved'?'auditApproved':state==='pending'?'auditPending':state==='rejected'?'auditRejected':'auditUnknown')}</Badge>
}
export function AuditStatus({status,reason}:{status?:number;reason?:string}){return <div className="lc-audit-state"><StatusBadge state={status===1?'approved':status===0?'pending':status===-1?'rejected':'unknown'}/>{reason&&<span className="lc-muted">{reason}</span>}</div>}
