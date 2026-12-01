import { matchCatalog } from './catalog.ts'
import type {LaunchBatch,LaunchCandidate,LaunchItem,StartupPreset} from '../types'
const pathKey=(value:string)=>value.replace(/\\/g,'/').toLocaleLowerCase()
export function launchKey(item:Pick<LaunchItem,'target'> & {args?:string;workingDirectory?:string}) {
 const target=/^[a-z]+:\/\//i.test(item.target)?item.target.trim():pathKey(item.target.trim())
 const directory=pathKey(item.workingDirectory??'').replace(/\/+$/,'')
 const cwd=/\.exe$/i.test(target)&&directory===target.slice(0,target.lastIndexOf('/'))?'':directory
 return JSON.stringify([target,item.args??'',cwd])
}
export function uniqueCandidates(items:readonly LaunchCandidate[]):LaunchCandidate[] {
 const seen=new Set<string>()
 return items.filter(item=>{const key=launchKey(item);if(seen.has(key))return false;seen.add(key);return true})
}
export function commonCandidates(favorites:LaunchCandidate[],recent:LaunchCandidate[],installed:LaunchCandidate[]):LaunchCandidate[] {
 return uniqueCandidates([...favorites,...recent,...installed].filter(item=>matchCatalog(item)))
}
export function appendCandidates(preset:StartupPreset,batches:LaunchBatch[],candidates:LaunchCandidate[],batchId:string,makeId:()=>string):StartupPreset {
 const seen=new Set(preset.items.map(launchKey)),items=[...preset.items],added:string[]=[]
 for(const candidate of candidates){const key=launchKey(candidate);if(seen.has(key))continue;seen.add(key);const item:LaunchItem={...candidate,id:makeId(),args:candidate.args??'',workingDirectory:candidate.workingDirectory??'',delaySeconds:0,enabled:true};items.push(item);added.push(item.id)}
 const target=batches.some(batch=>batch.id===batchId)?batchId:batches[0]?.id??'default'
 const groups=batches.length?batches:[{id:target,waitSeconds:0,itemIds:[]}]
 return {...preset,items,batches:groups.map(batch=>batch.id===target?{...batch,itemIds:[...batch.itemIds,...added]}:{...batch,itemIds:[...batch.itemIds]})}
}
export function moveToBatch(batches:LaunchBatch[],itemId:string,batchId:string,targetId?:string,before=true):LaunchBatch[] {
 if(!batches.some(batch=>batch.id===batchId)||targetId===itemId&&batches.find(batch=>batch.id===batchId)?.itemIds.includes(itemId))return batches
 return batches.map(batch=>{const ids=batch.itemIds.filter(id=>id!==itemId);if(batch.id===batchId){const position=targetId?ids.indexOf(targetId):-1;ids.splice(position<0?ids.length:position+(before?0:1),0,itemId)}return {...batch,itemIds:ids}})
}

export function obsLaunchItem(candidate:LaunchCandidate):LaunchItem|null {
 const target=candidate.resolvedPath||candidate.target
 if(!/\.exe$/i.test(target)&&!target.startsWith('shell:AppsFolder'))return null
 return {...candidate,id:'open-obs',name:'OBS Studio',target,args:'',workingDirectory:candidate.workingDirectory??'',delaySeconds:0,enabled:true}
}
