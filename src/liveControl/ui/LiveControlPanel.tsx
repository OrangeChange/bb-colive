import { useEffect, useRef, useState } from 'react'
import { Play, Square, Radio, Rocket, Monitor, Film, X, RefreshCw } from 'lucide-react'
import { ConnectBar } from '../../components/ConnectBar'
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

export function LiveControlPanel({active=true}:{active?:boolean}) {
 useUiLanguage()
 const state=useLiveControlStore(),[tab,setTab]=useState('room'),[confirm,setConfirm]=useState<'start'|'stop'|null>(null)
 const loaded=useRef(false)
 useEffect(()=>{if(active&&!loaded.current){loaded.current=true;void(async()=>{await state.refreshRoom();await Promise.all([state.refreshAreas(),state.refreshCovers(),state.refreshReplays()])})()}},[active])
 useEffect(()=>{if(!state.obs.connected||(!active&&state.run.status!=='running'&&!state.obs.streaming))return;const timer=setInterval(()=>{void useLiveControlStore.getState().refreshObs()},3000);return()=>clearInterval(timer)},[active,state.obs.connected,state.obs.streaming,state.run.status])
 const locked=state.busy||state.run.status==='running',canStop=!!(state.hasBoundObs||state.room?.liveStatus===1||state.roomStartUncertain),running=state.run.status==='running'
 const live=state.room?.liveStatus===1||state.obs.streaming||state.obs.recording
 const confirmTitle=confirm==='start'?state.settings.obs.enabled?'startBroadcast':'startRoom':state.hasBoundObs?'stopAll':'stopRoom'
 const execute=()=>{void(confirm==='start'?state.startBroadcast():state.stopAll()).then(ok=>{if(ok)setConfirm(null)})}
 const retryable=(state.run.status==='partial'||state.run.status==='failed')&&(state.run.mode==='launch'||state.run.mode==='apply-live')&&state.run.steps.some(step=>step.status==='failed')
 const tabs=[{id:'room',label:lc('room'),icon:Radio},{id:'startup',label:lc('startupTab'),icon:Rocket},{id:'obs',label:lc('obs'),icon:Monitor},{id:'replays',label:lc('replays'),icon:Film}]
 return <div className="lc-workspace flex min-h-0 flex-1 flex-col"><ConnectBar/><main className="lc-main"><section className="lc-panel" aria-label={lc('title')}>
  <header className="lc-header"><div><h1 className="ui-type-section-title">{lc('title')}</h1><p className="lc-muted">{state.room?lc('controlRoom',{name:state.room.name,id:state.room.roomId}):lc('ownRoomHint')}</p></div>{tab==='room'&&<Button variant="ghost" disabled={locked} onClick={()=>void state.refreshRoom()}><RefreshCw/>{lc('refresh')}</Button>}</header>
  <Tabs value={tab} onValueChange={setTab} className="lc-tabs-root">
   <TabsList variant="line" className="lc-tabs" aria-label={lc('title')}>{tabs.map(({id,label,icon:Icon})=><TabsTrigger key={id} value={id}><Icon aria-hidden="true"/>{label}</TabsTrigger>)}</TabsList>
   {tabs.map(({id})=><TabsContent value={id} key={id} forceMount hidden={tab!==id} className="lc-tab-page"><ScrollArea className="lc-content"><div className="lc-page">{id==='room'?<RoomSection/>:id==='startup'?<StartupSection active={active&&tab==='startup'} onOpenObs={()=>setTab('obs')}/>:id==='obs'?<ObsSection/>:<ReplaySection/>}</div></ScrollArea></TabsContent>)}
  </Tabs>
  {(state.error||state.notice||state.verificationUrl)&&<div className="lc-feedback" role={state.error?'alert':'status'}><span>{state.error||state.notice}</span>{state.verificationUrl&&<Button variant="outline" onClick={()=>openExternal(state.verificationUrl!)}>{lc('verify')}</Button>}<Button variant="ghost" size="icon-sm" aria-label={lc('close')} onClick={state.clearFeedback}><X/></Button></div>}
  {state.run.status!=='idle'&&<div className="lc-run"><Row><strong>{lc('runStatus')} · {state.run.mode==='start-live'?lc('startBroadcast'):state.run.presetName||lc('preset')}</strong><span>{running&&state.run.waitingSeconds?lc('waitingSeconds',{seconds:state.run.waitingSeconds}):lc(state.run.status)}</span><span className="lc-muted">{state.run.steps.filter(step=>step.status==='completed'||step.status==='skipped').length}/{state.run.steps.length}</span>{state.run.steps.some(step=>step.status==='failed')&&<span>{lc('failedCount',{count:state.run.steps.filter(step=>step.status==='failed').length})}</span>}{running&&<Button variant="outline" onClick={state.cancelRun}>{lc('cancelRun')}</Button>}{retryable&&<Button variant="outline" disabled={locked} onClick={()=>void state.retryFailedLaunch()}>{lc('retryFailedItems')}</Button>}</Row><ol>{state.run.steps.map(step=><li key={step.id}><span>{step.label}</span><span>{lc(step.status)}</span>{step.message&&<span className="lc-muted">{step.message}</span>}</li>)}</ol>{state.run.error&&<p role="alert">{state.run.error}</p>}</div>}
  <footer className="lc-footer" aria-label={lc('roomActions')}><span className="lc-muted lc-live-status"><span className={`lc-status-dot ${state.room?.liveStatus===1?'is-live':''}`}/>{lc(state.roomStartUncertain?'uncertain':state.room?.liveStatus===1?'live':'offline')} · OBS {lc(state.obs.connected?state.obs.streaming?'streaming':'notStreaming':'disconnected')}</span>
   <div className="lc-footer-actions"><UiSelect ariaLabel={lc('preset')} value={state.settings.activePresetId} disabled={locked} options={state.settings.presets.map(p=>({value:p.id,label:p.name||lc('preset')}))} onValueChange={state.selectPreset}/>
    <Button variant="outline" disabled={locked} onClick={()=>void state.runPreset(live?'apply-live':'launch')}><Rocket/>{lc(live?'applyPreset':'launch')}</Button>
    <Button variant={canStop?'destructive-outline':'default'} disabled={locked||!state.room} onClick={()=>setConfirm(canStop?'stop':'start')}>{canStop?<Square/>:<Play/>}{lc(canStop?state.hasBoundObs?'stopAll':'stopRoom':state.settings.obs.enabled?'startBroadcast':'startRoom')}</Button>
   </div>
  </footer>
  {confirm&&<Modal title={lc(confirmTitle)} onClose={()=>{if(!locked)setConfirm(null)}}><p>{lc(confirm==='start'?state.settings.obs.enabled?'broadcastConfirm':'startRoomConfirm':state.hasBoundObs?'stopConfirm':'stopRoomConfirm')}</p><Row><Button variant="outline" disabled={locked} onClick={()=>setConfirm(null)}>{lc('cancel')}</Button><Button disabled={locked} onClick={execute}>{lc('confirm')}</Button></Row></Modal>}
 </section></main></div>
}
