import type { ReactNode } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { Dialog, DialogContent, DialogTitle } from '../../components/shadcn/dialog'
import { useLiveControlStore } from '../controller'
import { lc } from '../messages'

export function openExternal(url:string){void openUrl(url).catch(cause=>useLiveControlStore.setState({errorSource:undefined,error:lc('fetchError',{message:String(cause)})}))}
export function Field({label,children}:{label:string;children:ReactNode}) {return <label className="lc-field"><span>{label}</span>{children}</label>}
export function Row({children}:{children:ReactNode}) {return <div className="lc-row">{children}</div>}
export function Modal({title,onClose,children,className='',returnFocus}:{title:string;onClose:()=>void;children:ReactNode;className?:string;returnFocus?:()=>void}) {
 const error=useLiveControlStore(state=>state.error)
 return <Dialog open onOpenChange={open=>{if(!open)onClose()}}><DialogContent onCloseAutoFocus={returnFocus?event=>{event.preventDefault();returnFocus()}:undefined} className={`lc-dialog ${className}`} aria-describedby={undefined}><DialogTitle>{title}</DialogTitle>{children}{error&&<p role="alert">{error}</p>}</DialogContent></Dialog>
}
