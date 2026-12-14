import QRCode from 'qrcode'
import { recordOperation } from '../../diagnostics/operationDiagnostics'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../components/shadcn/dialog'
import {RoomManagementSection} from './RoomManagementSection'
import { useEffect, useRef, useState } from 'react'
import { Play, Square, Radio, Rocket, Monitor, Film, X, RefreshCw, ShieldCheck } from 'lucide-react'
import { WorkspaceNotice } from '../../components/WorkspaceNotice'
import '../../components/themeWorkspace.css'
import { Button } from '../../components/shadcn/button'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../components/shadcn/tabs'
import { ScrollArea } from '../../components/shadcn/scroll-area'
import { UiSelect } from '../../components/ui/Select'
import { useUiLanguage } from '../../i18n/react'
import { useLiveControlStore } from '../controller'
import { lc } from '../messages'
import { RoomSection } from './RoomSection'
import { StartupSection } from './StartupSection'
import { ObsSection } from './ObsSection'
import { ReplaySection } from './ReplaySection'
import { Modal, Row, openExternal } from './primitives'
import './liveControl.css'

function recordVerification(requestId:string|undefined,action:string,outcome:string){
 recordOperation('live-control',action,outcome,{requestId},{status:outcome})
}

function VerificationDialog({code,url,requestId,onClose}:{requestId?:string;code:string;url?:string;onClose:()=>void}){
 const [image,setImage]=useState<string>()
 const [failed,setFailed]=useState(false)
 useEffect(()=>{
  if(/^data:image\/(png|jpe?g|webp);base64,/i.test(code)){setImage(code);return}
  if(code.startsWith('iVBORw0KGgo')||code.startsWith('/9j/')){
   setImage('data:image/'+(code.startsWith('/')?'jpeg':'png')+';base64,'+code)
   return
  }
  let active=true
  void QRCode.toDataURL(code,{width:232,margin:4}).then(value=>{if(active){recordVerification(requestId,'verification-generate','success');setImage(value)}},()=>{if(active){recordVerification(requestId,'verification-generate','failure');setFailed(true)}})
  return ()=>{active=false}
 },[code,requestId])
 return <Dialog open onOpenChange={open=>{if(!open)onClose()}}>
  <DialogContent className="sm:max-w-sm text-center" onOpenAutoFocus={()=>recordVerification(requestId,'verification-dialog','opened')}>
   <DialogTitle>{lc('verify')}</DialogTitle>
   {!failed&&<div className="mx-auto size-[232px] max-w-full">{image&&<img className="size-full object-contain" src={image} alt={lc('verify')} onLoad={()=>recordVerification(requestId,'verification-image','success')} onError={()=>{recordVerification(requestId,'verification-image','failure');setFailed(true)}}/>}</div>}
   <DialogDescription>{lc(failed?'verificationUnavailable':'scanVerification')}</DialogDescription>
   {url&&<Button variant="outline" onClick={()=>openExternal(url)}>{lc('verifyLink')}</Button>}
  </DialogContent>
 </Dialog>
}

export function LiveControlPanel({active=true}:{active?:boolean}) {
 useUiLanguage()
 const state=useLiveControlStore(),[tab,setTab]=useState('room'),[confirm,setConfirm]=useState(false)
 const [verificationOpen,setVerificationOpen]=useState(false)
 useEffect(()=>{setVerificationOpen(!!state.qrCode)},[state.qrCode])
 const loaded=useRef(false),seenRun=useRef(state.run),[notice,setNotice]=useState({id:0,message:''})
 useEffect(()=>{if(!active||confirm||state.busy)return;const finished=state.run!==seenRun.current&&(state.run.status==='completed'||state.run.status==='cancelled');seenRun.current=state.run;const message=state.notice||(finished?lc(state.run.mode==='start-live'?'startBroadcast':state.run.mode==='apply-live'?'applyPreset':'launch')+' · '+lc(state.run.status):'');if(message){setNotice(value=>({id:value.id+1,message}));if(state.notice)useLiveControlStore.setState({notice:''})}},[active,confirm,state.busy,state.notice,state.run])
 useEffect(()=>{if(active&&!loaded.current){loaded.current=true;void(async()=>{await state.refreshRoom();await Promise.all([state.refreshAreas(),state.refreshCovers(),state.refreshReplays()])})()}},[active])
 useEffect(()=>{if(!active)return;let disposed=false;const sync=()=>{if(disposed||document.hidden)return;void useLiveControlStore.getState().syncRoom()};sync();const timer=setInterval(sync,15000);document.addEventListener('visibilitychange',sync);return()=>{disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',sync)}},[active])
 useEffect(()=>{if(!active&&!state.obs.streaming&&!state.hasBoundObs)return;const timer=setInterval(()=>{void useLiveControlStore.getState().refreshObs()},3000);return()=>clearInterval(timer)},[active,state.obs.streaming,state.hasBoundObs])
 const locked=state.busy||state.run.status==='running',canStop=!!(state.hasBoundObs||state.room?.liveStatus===1||state.roomStartUncertain),running=state.run.status==='running'
 const live=state.room?.liveStatus===1||state.obs.streaming||state.obs.recording
 const confirmTitle=state.hasBoundObs?'stopAll':'stopRoom'
 const execute=()=>{void state.stopAll().then(ok=>{if(ok)setConfirm(false)})}
 const retryable=(state.run.status==='partial'||state.run.status==='failed')&&(state.run.mode==='launch'||state.run.mode==='apply-live')&&state.run.steps.some(step=>step.status==='failed')
 const tabs=[{id:'room',label:lc('room'),icon:Radio},{id:'startup',label:lc('startupTab'),icon:Rocket},{id:'obs',label:lc('obs'),icon:Monitor},{id:'replays',label:lc('replays'),icon:Film},{id:'management',label:lc('roomManagement'),icon:ShieldCheck}]
 return <div className="lc-workspace flex min-h-0 flex-1 flex-col"><main className="lc-main"><section className="lc-panel" aria-label={lc('title')}>
  <header className="lc-header"><div><h1 className="ui-type-section-title">{lc('title')}</h1><p className="lc-muted">{state.room?lc('controlRoom',{name:state.room.name,id:state.room.roomId}):lc('ownRoomHint')}</p></div>{tab==='room'&&<Button variant="ghost" disabled={locked} onClick={()=>void state.refreshRoom()}><RefreshCw/>{lc('refresh')}</Button>}</header>
  <Tabs value={tab} onValueChange={setTab} className="lc-tabs-root">
   <TabsList variant="line" className="lc-tabs" aria-label={lc('title')}>{tabs.map(({id,label,icon:Icon})=><TabsTrigger key={id} value={id}><Icon aria-hidden="true"/>{label}</TabsTrigger>)}</TabsList>
   {tabs.map(({id})=><TabsContent value={id} key={id} forceMount hidden={tab!==id} className="lc-tab-page"><ScrollArea className="lc-content"><div className="lc-page">{id==='room'?<RoomSection/>:id==='startup'?<StartupSection active={active&&tab==='startup'} onOpenObs={()=>setTab('obs')}/>:id==='obs'?<ObsSection active={active&&tab==='obs'}/>:id==='replays'?<ReplaySection active={active&&tab==='replays'}/>:<RoomManagementSection active={active&&tab==='management'}/>}</div></ScrollArea></TabsContent>)}
  </Tabs>
  {active&&verificationOpen&&state.qrCode&&<VerificationDialog key={state.verificationRequestId} requestId={state.verificationRequestId} code={state.qrCode} url={state.verificationUrl} onClose={()=>setVerificationOpen(false)}/>}
  {(state.error||state.verificationUrl||state.qrCode)&&<div className="lc-feedback" role={state.error?'alert':'status'}>
   <span>{state.error}</span>
   {(state.qrCode||state.verificationUrl)&&<Button variant="outline" onClick={()=>state.qrCode?setVerificationOpen(true):openExternal(state.verificationUrl!)}>{lc('verify')}</Button>}
   <Button variant="ghost" size="icon-sm" aria-label={lc('close')} onClick={state.clearFeedback}><X/></Button>
  </div>}
  {(running||state.run.status==='partial'||state.run.status==='failed')&&<div className="lc-run"><Row><strong>{lc('runStatus')} · {state.run.mode==='start-live'?lc('startBroadcast'):state.run.presetName||lc('preset')}</strong><span>{running&&state.run.waitingSeconds?lc('waitingSeconds',{seconds:state.run.waitingSeconds}):lc(state.run.status)}</span><span className="lc-muted">{state.run.steps.filter(step=>step.status==='completed'||step.status==='skipped').length}/{state.run.steps.length}</span>{state.run.steps.some(step=>step.status==='failed')&&<span>{lc('failedCount',{count:state.run.steps.filter(step=>step.status==='failed').length})}</span>}{running&&<Button variant="outline" onClick={state.cancelRun}>{lc('cancelRun')}</Button>}{state.run.mode==='start-live'&&state.run.status==='failed'&&state.room?.liveStatus===1&&state.streamInfo&&<Button variant="outline" disabled={locked||!state.obs.connected} onClick={()=>void state.startObsStream()}>{lc('retryStream')}</Button>}{retryable&&<Button variant="outline" disabled={locked} onClick={()=>void state.retryFailedLaunch()}>{lc('retryFailedItems')}</Button>}</Row><ol>{state.run.steps.map(step=><li key={step.id}><span>{step.label}</span><span>{lc(step.status)}</span>{step.message&&<span className="lc-muted">{step.message}</span>}</li>)}</ol>{state.run.error&&<p role="alert">{state.run.error}</p>}</div>}
  {state.stopObsUnconfirmed&&<div className="lc-feedback" role="alert"><span>{lc('obsStopUnknown')}</span><Button variant="outline" disabled={locked||state.room?.liveStatus!==1} onClick={()=>setConfirm(true)}>{lc('endRoomOnly')}</Button></div>}
  <footer className="lc-footer" aria-label={lc('roomActions')}><span className="lc-muted lc-live-status"><span className={`lc-status-dot ${state.room?.liveStatus===1?'is-live':''}`}/>{lc(state.roomStartUncertain?'uncertain':state.room?.liveStatus===1?'live':'offline')} · OBS {lc(state.obs.connected?state.obs.streaming?'streaming':'notStreaming':'disconnected')}</span>
   <div className="lc-footer-actions"><UiSelect ariaLabel={lc('preset')} value={state.settings.activePresetId} disabled={locked} options={state.settings.presets.map(p=>({value:p.id,label:p.name||lc('preset')}))} onValueChange={state.selectPreset}/>
    <Button variant="outline" disabled={locked} onClick={()=>void state.runPreset(live?'apply-live':'launch')}><Rocket/>{lc(live?'applyPreset':'launch')}</Button>
    <Button variant={canStop?'destructive-outline':'default'} disabled={locked||!state.room} onClick={()=>{if(canStop)setConfirm(true);else if(state.roomDraftDirty){setTab('room');useLiveControlStore.setState({errorSource:undefined,error:lc('saveBeforeStart')})}else void state.startBroadcast()}}>{canStop?<Square/>:<Play/>}{lc(canStop?state.hasBoundObs?'stopAll':'stopRoom':state.settings.obs.enabled?'startBroadcast':'startRoom')}</Button>
   </div>
  </footer>
  {active&&!confirm&&notice.message&&<WorkspaceNotice key={notice.id} message={notice.message} onDismiss={()=>setNotice(value=>({...value,message:''}))}/>}
  {confirm&&<Modal title={lc(confirmTitle)} onClose={()=>{if(!locked)setConfirm(false)}}><p>{lc(state.hasBoundObs?'stopConfirm':'stopRoomConfirm')}</p><Row><Button variant="outline" disabled={locked} onClick={()=>setConfirm(false)}>{lc('cancel')}</Button>{state.stopObsUnconfirmed&&<Button variant="outline" disabled={locked||state.room?.liveStatus!==1} onClick={()=>void state.stopRoom().then(ok=>{if(ok)setConfirm(false)})}>{lc('endRoomOnly')}</Button>}<Button disabled={locked} onClick={execute}>{lc('confirm')}</Button></Row></Modal>}
 </section></main></div>
}
