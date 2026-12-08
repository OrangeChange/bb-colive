import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
let server,task,pause,records=[],storage=new Map();
const request={roomId:'2000000019',ownerName:'diagnostic',repository:{rollbackCloudRecoveryRun:async()=>{}}};
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const settle=async()=>{for(let n=0;n<100&&['starting','running'].includes(task.getSnapshot().status);n++)await tick()};
test.before(async()=>{
 globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 globalThis.__cloudDiagnostics={records,load:async()=>({status:'ready',binding:{serverId:'diagnostic-local'}}),run:async({previous})=>({...previous,pendingAssignments:0})};
 server=await createServer({configFile:false,root:process.cwd(),server:{middlewareMode:true,watch:null},optimizeDeps:{noDiscovery:true,include:[]},plugins:[{name:'cloud-ports',enforce:'pre',resolveId(id){if(id.endsWith('/diagnostics/featureDiagnostics.ts'))return '\0diagnostics';if(id==='./cloudRecoveryBinding.ts')return '\0binding';if(id==='./cloudRecoveryRunner.ts')return '\0runner'},load(id){if(id==='\0diagnostics')return 'export const recordFeatureDiagnostic=r=>globalThis.__cloudDiagnostics.records.push(r)';if(id==='\0binding')return 'export const createCloudRecoveryBindingClient=()=>({load:()=>globalThis.__cloudDiagnostics.load()})';if(id==='\0runner')return 'export const createCloudRecoveryState=()=>({cutId:null,pendingAssignments:0});export const recoveryStartState=s=>s;export const runCloudRecovery=args=>globalThis.__cloudDiagnostics.run(args)'}}]});
 ({cloudRecoveryTask:task,pauseCloudRecovery:pause}=await server.ssrLoadModule('/src/cloudSync/cloudRecoveryRuntime.ts'));
});
test.beforeEach(async()=>{await task.cancelRecovery();task.dismiss();records.length=0;storage.clear();globalThis.__cloudDiagnostics.load=async()=>({status:'ready',binding:{serverId:'diagnostic-local'}})});
test.after(async()=>{await task.cancelRecovery();await server.close();delete globalThis.__cloudDiagnostics;delete globalThis.localStorage});
function waitForAbort(){globalThis.__cloudDiagnostics.run=async({signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('diagnostic abort','AbortError')),{once:true}))}
test('执行中主动暂停不记为失败，实际暂停仅记录一次',async()=>{
 waitForAbort();await task.start(request);task.pause();await settle();assert.equal(task.getSnapshot().status,'paused');assert.equal(records.filter(r=>r.stage==='failure').length,0);assert.equal(records.filter(r=>r.action==='restore'&&r.outcome==='paused').length,1);
});
test('暂停请求先于实际暂停结果，重复请求不重复记录',async()=>{
 assert.equal(typeof pause,'function');const cleanup=Promise.withResolvers();globalThis.__cloudDiagnostics.run=async({signal,onJobStarted})=>{onJobStarted(()=>cleanup.promise);return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('diagnostic abort','AbortError')),{once:true}))};
 await task.start(request);assert.equal(pause(),true);assert.equal(pause(),false);await tick();assert.equal(task.getSnapshot().status,'running');assert.deepEqual(records.map(r=>r.outcome),['started','pause-requested']);cleanup.resolve();await settle();assert.equal(task.getSnapshot().status,'paused');assert.deepEqual(records.map(r=>r.outcome),['started','pause-requested','paused']);assert(records.every(r=>r.requestId===task.getSnapshot().recoveryRunId));
});
test('准备阶段的暂停等待准备退出后才记录实际暂停',async()=>{
 assert.equal(typeof pause,'function');const ready=Promise.withResolvers();globalThis.__cloudDiagnostics.load=()=>ready.promise;const start=task.start(request);assert.equal(pause(),true);assert.deepEqual(records.map(r=>r.outcome),['pause-requested']);ready.resolve({status:'ready',binding:{serverId:'diagnostic-local'}});await start;await settle();assert.equal(task.getSnapshot().status,'paused');assert.deepEqual(records.map(r=>r.outcome),['pause-requested','paused']);
});
test('增量回退期间暂停不误记为失败',async()=>{
 assert.equal(typeof pause,'function');storage.set('bb-colive.cloud-recovery.diagnostic-local.2000000019',JSON.stringify({cutId:'old-cut'}));let calls=0;globalThis.__cloudDiagnostics.run=async({signal})=>{if(++calls===1)throw Error('delta_base_expired');return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('diagnostic abort','AbortError')),{once:true}))};await task.start(request);for(let n=0;n<100&&calls<2;n++)await tick();assert.equal(calls,2);pause();await settle();assert.equal(task.getSnapshot().status,'paused');assert.equal(records.filter(r=>r.stage==='failure').length,0);
});
test('完成、真正失败和超时保持各自结果',async()=>{
 for(const [name,error]of [['complete',null],['failed',Error('network unavailable')],['failed',new DOMException('deadline','TimeoutError')]]){records.length=0;globalThis.__cloudDiagnostics.run=async({previous})=>{if(error)throw error;return {...previous,pendingAssignments:0}};await task.start(request);await settle();assert.equal(task.getSnapshot().status,name);assert.equal(records.filter(r=>r.stage==='cancel').length,0);assert.equal(records.at(-1).stage,name==='complete'?'success':'failure');assert.equal(pause(),false);}
});

test('暂停请求未中断已完成的恢复时不生成虚假暂停终态',async()=>{
 const finish=Promise.withResolvers();globalThis.__cloudDiagnostics.run=()=>finish.promise;await task.start(request);pause();assert.deepEqual(records.map(r=>r.outcome),['started','pause-requested']);finish.resolve({pendingAssignments:0});await settle();assert.equal(task.getSnapshot().status,'complete');assert.equal(records.filter(r=>r.outcome==='paused').length,0);assert.equal(records.at(-1).stage,'success');
});
test('暂停后重试可再次请求暂停，保持同一恢复任务关联',async()=>{
 waitForAbort();await task.start(request);pause();await settle();const runId=task.getSnapshot().recoveryRunId;await task.retry();assert.equal(pause(),true);await settle();assert.equal(records.filter(r=>r.outcome==='pause-requested').length,2);assert.equal(records.filter(r=>r.outcome==='paused').length,2);assert(records.every(r=>r.requestId===runId));
});
