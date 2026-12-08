import {useRef,useState} from 'react'
import {ImagePlus,Pencil,Trash2} from 'lucide-react'
import {Button} from '../../components/shadcn/button'
import {useLiveControlStore} from '../controller'
import type {CoverTarget} from '../management'
import {lc} from '../messages'
import {Modal,Row} from './primitives'
import {CoverEditor} from './CoverEditor'
import {AuditStatus} from './StatusBadge'
export function MultiCoverSection(){
 const s=useLiveControlStore(),room=s.room,multi=room?.multiCover,file=useRef<HTMLInputElement>(null)
 const [target,setTarget]=useState<CoverTarget>(),[choosing,setChoosing]=useState(false),[image,setImage]=useState<string|File>(),[deleting,setDeleting]=useState<CoverTarget>()
 if(!room||!multi?.hasPermission)return null
 const locked=s.busy||s.run.status==='running'
 const choose=(id?:string)=>{setTarget({roomId:room.roomId,coverId:id});setChoosing(true);void s.refreshCovers()}
 return <section className="lc-extra-cover lc-section"><div className="lc-page-toolbar"><h3>{lc('extraCover')}</h3>{!multi.covers.length&&<Button variant="outline" disabled={locked} onClick={()=>choose()}><ImagePlus/>{lc('addExtraCover')}</Button>}</div>{multi.tips&&<p className="lc-muted">{multi.tips}</p>}
 {multi.covers.map(cover=><div className="lc-extra-cover-item" key={cover.id}><div className="lc-cover-preview"><img src={cover.url} alt={lc('extraCover')} referrerPolicy="no-referrer"/></div><AuditStatus status={cover.status} reason={cover.reason}/><Row><Button variant="outline" disabled={locked} onClick={()=>choose(cover.id)}>{lc('replaceCover')}</Button><Button variant="outline" disabled={locked||!cover.url} onClick={()=>{setTarget({roomId:room.roomId,coverId:cover.id});setImage(cover.url)}}><Pencil/>{lc('edit')}</Button><Button variant="ghost" size="icon" disabled={locked} aria-label={lc('removeEntry')} onClick={()=>setDeleting({roomId:room.roomId,coverId:cover.id})}><Trash2/></Button></Row></div>)}
 <input ref={file} className="lc-image-input" type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];if(f){setChoosing(false);setImage(f)}e.target.value=''}}/>
 {choosing&&target&&<Modal title={lc('extraCover')} onClose={()=>setChoosing(false)}><div className="lc-page-toolbar"><h3>{lc('coverHistory')}</h3><Button variant="outline" onClick={()=>file.current?.click()}><ImagePlus/>{lc('chooseImage')}</Button></div><div className="lc-covers">{s.covers.map(cover=><div className="lc-cover" key={cover.id}><img src={cover.url} alt={lc('cover')} referrerPolicy="no-referrer"/><Row><Button variant="outline" disabled={locked} onClick={()=>void s.saveCoverUrl(cover.url,target).then(ok=>{if(ok)setChoosing(false)})}>{lc('useCover')}</Button><Button variant="outline" disabled={locked} onClick={()=>{setChoosing(false);setImage(cover.url)}}>{lc('edit')}</Button></Row></div>)}</div></Modal>}
 {image&&target&&<CoverEditor source={image} target={target} onClose={()=>setImage(undefined)}/>}
 {deleting&&<Modal title={lc('removeEntry')} onClose={()=>{if(!locked)setDeleting(undefined)}}><p>{lc('deleteExtraCover')}</p><div className="lc-dialog-actions"><Button variant="outline" disabled={locked} onClick={()=>setDeleting(undefined)}>{lc('cancel')}</Button><Button disabled={locked} onClick={()=>void s.removeMultiCover(deleting.coverId!,deleting.roomId).then(ok=>{if(ok)setDeleting(undefined)})}>{lc('removeEntry')}</Button></div></Modal>}
 </section>
}
