import {MultiCoverSection} from './MultiCoverSection'
import {AuditStatus,StatusBadge} from './StatusBadge'
import { useEffect, useRef, useState } from 'react'
import { History, ImagePlus, Pencil, Save, Star } from 'lucide-react'
import { Button } from '../../components/shadcn/button'
import { Input } from '../../components/shadcn/input'
import { Textarea } from '../../components/shadcn/textarea'
import { Popover, PopoverTrigger, PopoverContent } from '../../components/shadcn/popover'
import { useLiveControlStore } from '../controller'
import { lc } from '../messages'
import { Field, Row, Modal } from './primitives'
import { AreaPicker } from './AreaPicker'
import { CoverEditor } from './CoverEditor'
import { collectTitles, syncRoomDraft, type RoomDraft } from './model'

export function RoomSection(){
 const s=useLiveControlStore(),[draft,setDraft]=useState<RoomDraft|null>(null),[history,setHistory]=useState(false),[image,setImage]=useState<string|File|null>(null),[areaOpen,setAreaOpen]=useState(false),[titleOpen,setTitleOpen]=useState(false)
 const [showKey,setShowKey]=useState(false),[copyNotice,setCopyNotice]=useState('')
 useEffect(()=>{setShowKey(false);setCopyNotice('')},[s.streamInfo?.key])
 const copyStream=async(value:string)=>{try{await navigator.clipboard.writeText(value);setCopyNotice(lc('copied'))}catch{setCopyNotice(lc('copyFailed'))}}
 const file=useRef<HTMLInputElement>(null),baseline=useRef<RoomDraft|null>(null)
 useEffect(()=>{if(!s.room)return;const next:RoomDraft={roomId:s.room.roomId,title:s.room.title,areaId:s.room.areaId,announcement:s.room.announcement},previous=baseline.current;baseline.current=next;setDraft(current=>syncRoomDraft(current,previous,next))},[s.room])
 const dirty=!!(s.room&&draft&&(draft.title!==s.room.title||draft.areaId!==s.room.areaId||draft.announcement!==s.room.announcement))
 useEffect(()=>{useLiveControlStore.setState({roomDraftDirty:dirty})},[dirty])
 if(!s.room||!draft)return <div className="lc-empty"><p>{s.loading?lc('loading'):lc('noRoom')}</p><Button variant="outline" disabled={s.loading} onClick={()=>void s.refreshRoom()}>{lc('refresh')}</Button></div>
 const area=s.areas.find(a=>a.id===draft.areaId),label=area?`${area.parentName} / ${area.name}`:s.room.areaName
 const favorite=s.settings.favoriteAreaIds.includes(draft.areaId),locked=s.busy||s.run.status==='running'
 const titles=collectTitles(s.settings.titleHistory?.[s.room.uid]??[],[s.room.title],s.replays?.items.filter(item=>item.roomId===s.room!.roomId).map(item=>item.title)??[])
 const saveDetails=async()=>{const submitted={...draft};if(await s.saveRoomDetails(submitted)){const actual=useLiveControlStore.getState().room;if(actual)setDraft(current=>syncRoomDraft(current,submitted,{roomId:actual.roomId,title:actual.title,areaId:actual.areaId,announcement:actual.announcement}))}}
 return <>

 {s.room.restriction&&<section className="lc-room-restriction lc-section"><StatusBadge state="rejected" label={lc('roomRestricted')}/>{s.room.restriction.reason&&<p>{s.room.restriction.reason}</p>}{s.room.restriction.until&&<p className="lc-muted">{lc('restrictionUntil',{time:s.room.restriction.until})}</p>}</section>}
 <div className="lc-room-layout">
  <section className="lc-cover-section lc-section"><h2>{lc('cover')}</h2><div className="lc-cover-preview">{s.room.coverUrl?<img src={s.room.coverUrl} alt={lc('cover')} referrerPolicy="no-referrer"/>:<span className="lc-muted">{lc('noCover')}</span>}</div><AuditStatus status={s.room.coverStatus} reason={s.room.coverReason}/><Row><Button variant="outline" disabled={locked} onClick={()=>{setHistory(true);void s.refreshCovers()}}><ImagePlus/>{lc('replaceCover')}</Button><Button variant="outline" disabled={locked||!s.room.coverUrl} onClick={()=>setImage(s.room!.coverUrl)}><Pencil/>{lc('edit')}</Button></Row><input ref={file} className="lc-image-input" type="file" accept="image/*" onChange={e=>{const chosen=e.target.files?.[0];if(chosen){setHistory(false);setImage(chosen)}e.target.value=''}}/>
  <MultiCoverSection/></section>
  <section className="lc-room-details lc-section"><Field label={lc('roomTitle')}><div className="lc-title-input"><Input value={draft.title} disabled={locked} onChange={e=>setDraft({...draft,title:e.target.value})}/><Popover open={titleOpen} onOpenChange={setTitleOpen}><PopoverTrigger asChild><Button variant="outline" disabled={locked} aria-label={lc('titleHistory')}><History/>{lc('history')}</Button></PopoverTrigger><PopoverContent align="end" className="lc-title-history"><h3>{lc('titleHistory')}</h3>{titles.map(title=><Button variant="ghost" key={title} onClick={()=>{setDraft({...draft,title});setTitleOpen(false)}}>{title}</Button>)}{!titles.length&&<p className="lc-muted">{lc('noTitleHistory')}</p>}</PopoverContent></Popover></div></Field><AuditStatus status={s.room.titleAuditStatus} reason={s.room.titleAuditReason}/>
   <div className="lc-field"><span>{lc('area')}</span><Row><span className="lc-current-area">{label||lc('unknown')}</span><Button variant="outline" disabled={locked} onClick={()=>{setAreaOpen(true);if(!s.areas.length)void s.refreshAreas()}}>{lc('changeArea')}</Button><Button variant="ghost" size="icon" disabled={locked||!draft.areaId} aria-label={lc(favorite?'unfavorite':'favorite')} aria-pressed={favorite} onClick={()=>s.setSettings({favoriteAreaIds:favorite?s.settings.favoriteAreaIds.filter(id=>id!==draft.areaId):[...s.settings.favoriteAreaIds,draft.areaId]})}><Star fill={favorite?'currentColor':'none'}/></Button></Row>
   {!!s.settings.favoriteAreaIds.length&&<div className="lc-favorites-inline"><span className="lc-muted">{lc('favorites')}</span>{s.areas.filter(a=>s.settings.favoriteAreaIds.includes(a.id)).map(a=><Button key={a.id} variant="ghost" size="sm" disabled={locked} aria-pressed={draft.areaId===a.id} onClick={()=>setDraft({...draft,areaId:a.id})}>{a.parentName} / {a.name}</Button>)}</div>}</div>
   <Field label={lc('announcement')}><Textarea className="resize-none" rows={3} value={draft.announcement} disabled={locked} onChange={e=>setDraft({...draft,announcement:e.target.value})}/></Field><Row><Button disabled={locked||!draft.title.trim()||!draft.areaId||!dirty} onClick={()=>void saveDetails()}><Save/>{lc('saveDetails')}</Button>{dirty&&<span className="lc-muted">{lc('unsaved')}</span>}</Row>
  </section>
 </div>
 {s.streamInfo&&<section className="lc-section lc-stream-info"><h2>{lc('streamInfo')}</h2><Field label={lc('streamAddress')}><Input readOnly value={s.streamInfo.server}/></Field><Row><Button variant="outline" onClick={()=>void copyStream(s.streamInfo!.server)}>{lc('copyAddress')}</Button></Row><Field label={lc('streamKey')}><Input readOnly type={showKey?'text':'password'} value={s.streamInfo.key} autoComplete="off"/></Field><Row><Button variant="outline" onClick={()=>void copyStream(s.streamInfo!.key)}>{lc('copyKey')}</Button><Button variant="ghost" onClick={()=>setShowKey(!showKey)}>{lc(showKey?'hideKey':'showKey')}</Button></Row>{copyNotice&&<p role="status">{copyNotice}</p>}</section>}
 {areaOpen&&<AreaPicker value={draft.areaId} onChoose={id=>setDraft({...draft,areaId:id})} onClose={()=>setAreaOpen(false)}/>}
 {history&&<Modal title={lc('replaceCover')} onClose={()=>setHistory(false)}><div className="lc-page-toolbar"><h3>{lc('coverHistory')}</h3><Button variant="outline" onClick={()=>file.current?.click()}><ImagePlus/>{lc('chooseImage')}</Button></div><p className="lc-muted">{lc('historyHint')}</p>{!s.covers.length&&<p className="lc-empty">{lc('noCovers')}</p>}<div className="lc-covers">{s.covers.map(cover=><div key={cover.id} className="lc-cover"><img src={cover.url} alt={cover.label??lc('cover')} referrerPolicy="no-referrer"/>{cover.status!==undefined&&<AuditStatus status={cover.status}/>}<Row><Button variant="outline" disabled={locked} onClick={()=>void s.saveRoom({coverUrl:cover.url}).then(ok=>{if(ok)setHistory(false)})}>{lc('useCover')}</Button><Button variant="outline" disabled={locked} onClick={()=>{setHistory(false);setImage(cover.url)}}>{lc('edit')}</Button></Row></div>)}</div></Modal>}
 {image&&<CoverEditor source={image} onClose={()=>setImage(null)}/>}
 </>
}
