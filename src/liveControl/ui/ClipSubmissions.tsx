import {useEffect,useRef,useState} from 'react'
import {RefreshCw} from 'lucide-react'
import {Button} from '../../components/shadcn/button'
import {useLiveControlStore} from '../controller'
import {useSession} from '../../stores/session'
import type {SubmissionPage} from '../types'
import {lc} from '../messages'
import {Row,openExternal} from './primitives'
import {StatusBadge} from './StatusBadge'
export function ClipSubmissions({active}:{active:boolean}){
 const mid=useSession(v=>v.session?.mid),[data,setData]=useState<SubmissionPage>(),[busy,setBusy]=useState(false),[error,setError]=useState('');const revision=useRef(0)
 const load=async(page=1)=>{const id=++revision.current;setBusy(true);setError('');try{const next=await useLiveControlStore.getState().loadSubmissions(page);if(id===revision.current)setData(next)}catch(e){if(id===revision.current){setData(undefined);setError(String(e))}}finally{if(id===revision.current)setBusy(false)}}
 useEffect(()=>{if(active)void load();return()=>{revision.current++}},[active,mid])
 return <section className="lc-section"><div className="lc-page-toolbar"><h2>{lc('prepareClip')}</h2><Button variant="ghost" disabled={busy} onClick={()=>void load(data?.page??1)}><RefreshCw/>{lc('refresh')}</Button></div>{error&&<p role="alert">{error}</p>}{busy&&<p className="lc-muted">{lc('loading')}</p>}{!busy&&data?.items.length===0&&<p className="lc-muted">{lc('noEntries')}</p>}<div className="lc-list">{data?.items.map((item,i)=><article className="lc-list-item" key={item.id||i}><div className="lc-list-main"><h3>{item.title}</h3><StatusBadge state={item.status==='failed'?'rejected':item.status==='processing'?'pending':item.status==='submitted'?'approved':'unknown'} label={lc(item.status==='failed'?'publishFailed':item.status==='processing'?'publishProcessing':item.status==='submitted'?'publishSubmitted':'auditUnknown')}/>{item.reason&&<p className="lc-muted">{item.reason}</p>}</div><Button variant="outline" onClick={()=>openExternal('https://member.bilibili.com/platform/upload-manager/article')}>{lc('submissionCenter')}</Button></article>)}</div>{data&&data.total>30&&<div className="lc-pagination"><span className="lc-muted">{lc('listPage',{page:data.page,pages:Math.ceil(data.total/30)})}</span><Row><Button variant="outline" disabled={busy||data.page<=1} onClick={()=>void load(data.page-1)}>{lc('previous')}</Button><Button variant="outline" disabled={busy||data.page*30>=data.total} onClick={()=>void load(data.page+1)}>{lc('next')}</Button></Row></div>}</section>
}
