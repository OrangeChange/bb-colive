import { useEffect, useRef, useState } from 'react'
import { AppWindow, File, Globe } from 'lucide-react'
import { getLaunchIcon } from '../desktop'
import type { LaunchCandidate } from '../types'
import './startupCatalog.css'

const icons=new Map<string,Promise<string|null>>()
export function LaunchIcon({item}:{item:Pick<LaunchCandidate,'target'|'kind'>}) {
 const element=useRef<HTMLSpanElement>(null),[icon,setIcon]=useState<string|null>(null)
 useEffect(()=>{
  setIcon(null)
  if(item.kind==='url'||!element.current)return
  let active=true
  const observer=new IntersectionObserver(entries=>{if(!entries.some(entry=>entry.isIntersecting))return;observer.disconnect();let request=icons.get(item.target);if(!request){request=getLaunchIcon(item.target).catch(()=>null);icons.set(item.target,request)}void request.then(value=>{if(active)setIcon(value)})})
  observer.observe(element.current)
  return()=>{active=false;observer.disconnect()}
 },[item.target,item.kind])
 const Fallback=item.kind==='url'?Globe:item.kind==='file'?File:AppWindow
 return <span ref={element} className="lc-launch-icon" aria-hidden="true">{icon?<img src={icon} alt="" width={24} height={24}/>:<Fallback size={24}/>}</span>
}
