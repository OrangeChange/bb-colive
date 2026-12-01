import type {LaunchBatch,LaunchCandidate,LaunchItem,StartupPreset} from '../types'
const pathKey=(value:string)=>value.replace(/\\/g,'/').toLocaleLowerCase()
export function launchKey(item:Pick<LaunchItem,'target'> & {args?:string;workingDirectory?:string}) {
 const target=/^[a-z]+:\/\//i.test(item.target)?item.target.trim():pathKey(item.target.trim())
 return JSON.stringify([target,item.args??'',pathKey(item.workingDirectory??'')])
}
export function uniqueCandidates(items:readonly LaunchCandidate[]):LaunchCandidate[] {
 const seen=new Set<string>()
 return items.filter(item=>{const key=launchKey(item);if(seen.has(key))return false;seen.add(key);return true})
}
export function commonCandidates(favorites:LaunchCandidate[],recent:LaunchCandidate[],installed:LaunchCandidate[]):LaunchCandidate[] {
 const common=installed.filter(item=>!item.background&&!/uninstall|unins\d|卸载|renderer|crash|helper|updater/i.test(`${item.name} ${item.target}`)&&/obs(?: studio|64\.exe)|chrome|firefox|msedge|edge\.exe|vlc|foobar|music|音乐|网易云|酷狗|酷我|vtube|vnyan|warudo|vseeface|live2d|直播姬|哔哩哔哩直播|blivechat/i.test(`${item.name} ${item.target}`))
 return uniqueCandidates([...favorites,...recent,...common])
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
