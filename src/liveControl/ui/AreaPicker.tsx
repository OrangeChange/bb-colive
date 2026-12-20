import { useMemo, useState } from 'react'
import { Search, X, Check, Star, ChevronRight } from 'lucide-react'
import { Button } from '../../components/shadcn/button'
import { Input } from '../../components/shadcn/input'
import { ScrollArea } from '../../components/shadcn/scroll-area'
import { useLiveControlStore } from '../controller'
import { lc } from '../messages'
import { Modal } from './primitives'
import { filterAreas } from './model'

export function AreaPicker({value,onChoose,onClose}:{value:number;onChoose:(id:number)=>void;onClose:()=>void}) {
 const s=useLiveControlStore(),[query,setQuery]=useState(''),[selected,setParent]=useState<number>()
 const parent=selected??s.areas.find(area=>area.id===value)?.parentId??s.areas[0]?.parentId
 const parents=useMemo(()=>[...new Map(s.areas.map(area=>[area.parentId,{id:area.parentId,name:area.parentName}])).values()],[s.areas])
 const found=filterAreas(s.areas,query),items=query.trim()?found:s.areas.filter(area=>area.parentId===parent),favorites=s.areas.filter(area=>s.settings.favoriteAreaIds.includes(area.id))
 const choose=(id:number)=>{onChoose(id);onClose()}
 const star=(id:number)=>s.setSettings({favoriteAreaIds:s.settings.favoriteAreaIds.includes(id)?s.settings.favoriteAreaIds.filter(value=>value!==id):[...s.settings.favoriteAreaIds,id]})
 if(!s.areas.length)return <Modal title={lc('chooseArea')} onClose={onClose} className="lc-area-dialog">
  <div className="lc-empty" role="status">{s.areaLoadFailed?<><p>{lc('areaLoadFailed')}</p><Button variant="outline" onClick={()=>void s.refreshAreas()}>{lc('refresh')}</Button></>:lc('loading')}</div>
 </Modal>
 return <Modal title={lc('chooseArea')} onClose={onClose} className="lc-area-dialog"><div className="lc-search"><Search aria-hidden="true"/><Input aria-label={lc('searchArea')} placeholder={lc('searchArea')} value={query} onChange={event=>setQuery(event.target.value)}/>{query&&<Button variant="ghost" size="icon-sm" aria-label={lc('clearSearch')} onClick={()=>setQuery('')}><X/></Button>}</div>
  {!!favorites.length&&<div className="lc-area-favorites"><span className="lc-muted">{lc('favorites')}</span><div className="lc-area-chips">{favorites.map(area=><Button key={area.id} variant="outline" aria-pressed={value===area.id} onClick={()=>choose(area.id)}>{area.parentName} / {area.name}</Button>)}</div></div>}
  <div className="lc-area-browser"><ScrollArea className="lc-area-parents"><nav aria-label={lc('parentArea')}>{parents.map(item=><Button key={item.id} variant="ghost" aria-pressed={parent===item.id&&!query} onClick={()=>{setParent(item.id);setQuery('')}}>{item.name}<ChevronRight/></Button>)}</nav></ScrollArea><ScrollArea className="lc-area-children"><div className="lc-area-grid" aria-label={lc('childArea')}>{items.map(area=><div className="lc-area-option" key={area.id} data-selected={value===area.id}><Button variant="ghost" className="lc-area-name" aria-pressed={value===area.id} onClick={()=>choose(area.id)}><span>{query&&<small>{area.parentName}</small>}{area.name}</span>{value===area.id&&<Check/>}</Button><Button variant="ghost" size="icon-sm" aria-label={`${lc(s.settings.favoriteAreaIds.includes(area.id)?'unfavorite':'favorite')} ${area.name}`} aria-pressed={s.settings.favoriteAreaIds.includes(area.id)} onClick={()=>star(area.id)}><Star fill={s.settings.favoriteAreaIds.includes(area.id)?'currentColor':'none'}/></Button></div>)}{!items.length&&<p className="lc-empty">{lc('noAreaMatches')}</p>}</div></ScrollArea></div>
 </Modal>
}
