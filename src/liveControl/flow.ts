import type {LaunchCandidate, LaunchItem, LaunchResult, LaunchStep, LaunchBatch, StartupPreset} from './types';
const pathKey=(path:string)=>path.replace(/\\/g,'/').toLowerCase();
export function isAlreadyRunning(item:Pick<LaunchItem,'target'|'kind'|'args'>,running:Pick<LaunchCandidate,'target'|'resolvedPath'>[]):boolean {
 return item.kind==='application'&&/\.exe$/i.test(item.target)&&!item.args.trim()&&running.some(process=>pathKey(process.resolvedPath||process.target)===pathKey(item.target));
}
export function normalizeLaunchBatches(preset:StartupPreset):LaunchBatch[]{
 return preset.batches?.length?preset.batches.map(batch=>({...batch,itemIds:[...batch.itemIds]})):preset.items.length?preset.items.map(item=>({id:item.id,itemIds:[item.id],waitSeconds:item.delaySeconds})):[{id:'default',itemIds:[],waitSeconds:0}];
}
type LaunchIo={running:LaunchCandidate[];cancelled:()=>boolean;wait:(seconds:number)=>Promise<void>;launch:(item:LaunchItem)=>Promise<LaunchResult|void>;progress:(id:string,status:LaunchStep['status'],message?:string)=>void};
export async function executeLaunchBatches(preset:StartupPreset,io:LaunchIo){
 const running=[...io.running];
 for(const batch of normalizeLaunchBatches(preset)){
  if(io.cancelled())return;
  const items=batch.itemIds.map(id=>preset.items.find(item=>item.id===id)).filter((item):item is LaunchItem=>!!item&&item.enabled);
  const pending:LaunchItem[]=[],reserved=[...running];
  for(const item of items){if(isAlreadyRunning(item,reserved))io.progress(item.id,'skipped');else{pending.push(item);if(item.kind==='application'&&/\.exe$/i.test(item.target)&&!item.args.trim())reserved.push({name:item.name,target:item.target,kind:item.kind});}}
  if((preset.batches||pending.length)&&batch.waitSeconds>0)await io.wait(batch.waitSeconds);
  await Promise.allSettled(pending.map(async item=>{
   if(io.cancelled()){io.progress(item.id,'cancelled');return;}
   io.progress(item.id,'running');
   try{const result=await io.launch(item);if(item.kind==='application'&&/\.exe$/i.test(item.target)&&!item.args.trim())running.push({name:item.name,target:item.target,kind:item.kind});io.progress(item.id,result?.status==='already-running'?'skipped':'completed');}
   catch(error){io.progress(item.id,io.cancelled()?'cancelled':'failed',error instanceof Error?error.message:String(error));}
  }));
 }
}
export async function executeLaunchItems(items:LaunchItem[],io:LaunchIo){await executeLaunchBatches({id:'launch',name:'',items},io);}
export function sameService(a:Record<string,unknown>,b:Record<string,unknown>):boolean {
 const current=a.streamServiceSettings as Record<string,unknown>|undefined;
 const written=b.streamServiceSettings as Record<string,unknown>|undefined;
 return a.streamServiceType===b.streamServiceType&&!!current&&!!written&&Object.entries(written).every(([key,value])=>current[key]===value);
}
export async function connectObsWhenReady(connect:()=>Promise<void>,io:{started:boolean;check:()=>void;now:()=>number;wait:(milliseconds:number)=>Promise<void>}):Promise<void>{
 const deadline=io.now()+15000;
 for(;;){
  io.check();
  try{await connect();io.check();return;}
  catch(error){io.check();if(!io.started||io.now()>=deadline)throw error;await io.wait(Math.min(500,deadline-io.now()));}
 }
}
