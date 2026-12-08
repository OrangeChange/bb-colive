import type { ReactNode } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import {Button} from '../../components/shadcn/button'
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

export function managementErrorMessage(error:unknown){return error instanceof Error?error.message:String(error).replace(/^Error:\s*/, '')}
export function ManagementError({message,onRetry}:{message:string;onRetry:()=>void}){return <div className="lc-management-error" role="alert"><p>{message}</p><Button variant="outline" onClick={onRetry}>{lc('retry')}</Button></div>}
