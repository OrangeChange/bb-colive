import { useState } from 'react'
import { ChevronDown, Plug, RefreshCw } from 'lucide-react'
import { Checkbox } from '../../components/shadcn/checkbox'
import { Button } from '../../components/shadcn/button'
import { UiSelect } from '../../components/ui/Select'
import type { StartupPreset } from '../types'
import { useLiveControlStore } from '../controller'
import { lc } from '../messages'
import { Field, Row } from './primitives'

export function ObsPresetSettings({preset,locked,onOpenObs}:{preset:StartupPreset;locked:boolean;onOpenObs:()=>void}) {
 const s=useLiveControlStore(),[expanded,setExpanded]=useState(!!preset.obsProfile||!!preset.obsCollection),save=(patch:Partial<StartupPreset>)=>s.savePreset({...preset,...patch})
 const differentCollection=!!preset.obsCollection&&preset.obsCollection!==s.obs.collection,sceneCollection=preset.obsSceneCollection||preset.obsCollection||s.obs.collection
 const targetChanged=!!preset.obsProfile&&preset.obsProfile!==s.obs.profile||differentCollection
 const canChoose=s.obs.connected&&!differentCollection&&!locked,output=s.obs.streaming||s.obs.recording
 return <section className="lc-section lc-preset-obs"><div className="lc-page-toolbar"><h2>{lc('presetObs')}</h2><label className="lc-checkbox"><Checkbox checked={s.settings.obs.enabled} disabled={locked} onCheckedChange={value=>s.setSettings({obs:{...s.settings.obs,enabled:value===true}})}/>{lc('useObs')}</label></div>
 {!s.settings.obs.enabled?<p className="lc-muted">{lc('obsNotInPreset')}</p>:<><div className="lc-page-toolbar"><span className="lc-muted">{s.obs.connected?lc('obsCurrentTarget',{profile:s.obs.profile??'—',collection:s.obs.collection??'—'}):lc('connectToReadObs')}</span><Button variant="outline" disabled={locked} onClick={onOpenObs}><Plug/>{lc(s.obs.connected?'obsConnection':'connect')}</Button></div>
 <Field label={lc('presetScene')}><UiSelect ariaLabel={lc('presetScene')} value={preset.obsScene??''} disabled={!canChoose} options={[{value:'',label:lc('keepCurrentScene')},...s.obs.scenes.map(value=>({value,label:value}))]} onValueChange={value=>save({obsScene:value||undefined,obsSceneCollection:value?s.obs.collection:undefined})}/></Field>{preset.obsScene&&<p className="lc-muted">{lc('sceneBelongsTo',{name:sceneCollection??lc('unknown')})}</p>}{differentCollection&&<p className="lc-muted">{lc(output?'obsLoadAfterStop':'loadCollectionForScenes')}</p>}
 <div className="lc-obs-advanced"><Button variant="ghost" className="lc-disclosure-button" aria-expanded={expanded} disabled={locked} onClick={()=>setExpanded(!expanded)}>{lc('changeObsConfig')}<ChevronDown className={expanded?'is-expanded':''}/></Button>{expanded&&<div className="lc-obs-advanced-content"><p className="lc-muted">{lc('obsConfigScope')}</p><Row><Field label={lc('profile')}><UiSelect ariaLabel={lc('profile')} value={preset.obsProfile??''} disabled={!s.obs.connected||locked} options={[{value:'',label:lc('keepCurrent')},...s.obs.profiles.map(value=>({value,label:value}))]} onValueChange={value=>save({obsProfile:value||undefined})}/></Field><Field label={lc('collection')}><UiSelect ariaLabel={lc('collection')} value={preset.obsCollection??''} disabled={!s.obs.connected||locked} options={[{value:'',label:lc('keepCurrent')},...s.obs.collections.map(value=>({value,label:value}))]} onValueChange={value=>save({obsCollection:value||undefined,obsScene:undefined,obsSceneCollection:undefined})}/></Field></Row>{targetChanged&&<div className="lc-page-toolbar"><p className="lc-muted">{lc(output?'obsLoadAfterStop':'loadObsTargetHint')}</p><Button variant="outline" disabled={locked||!s.obs.connected||output} onClick={()=>void s.loadObsTarget(preset.obsProfile,preset.obsCollection)}><RefreshCw/>{lc('loadObsTarget')}</Button></div>}</div>}</div>
 </>}
 </section>
}
