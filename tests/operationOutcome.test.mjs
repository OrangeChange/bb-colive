import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'vite';
let server,recordOperation,records=[],activity=[];
test.before(async()=>{globalThis.__outcomeRecords=records;globalThis.__outcomeActivity=activity;server=await createServer({configFile:false,server:{middlewareMode:true,watch:null},optimizeDeps:{noDiscovery:true,include:[]},plugins:[{name:'diagnostic-ports',enforce:'pre',resolveId(id){if(id.endsWith('/diagnosticLogger.ts'))return '\0logger';if(id.endsWith('/featureDiagnostics.ts'))return '\0activity'},load(id){if(id==='\0logger')return 'export const getDiagnosticContext=()=>({record:r=>globalThis.__outcomeRecords.push(r)});export class DiagnosticStreamLogger {}';if(id==='\0activity')return 'export const recordFeatureActivity=(...r)=>globalThis.__outcomeActivity.push(r)'}}]});({recordOperation}=await server.ssrLoadModule('/src/diagnostics/operationDiagnostics.ts'))});
test.after(async()=>{await server.close();delete globalThis.__outcomeRecords;delete globalThis.__outcomeActivity});
test('跳过、忽略、部分完成与成功分别统计且保留原始结果',()=>{
 for(const outcome of ['skipped','ignored','partial','success','failure','cancelled'])recordOperation('live-control','acceptance',outcome,{requestId:'operation-1'});
 assert.deepEqual(records.map(r=>r.data.stage),['skip','skip','partial','success','failure','cancel']);
 assert.deepEqual(activity.map(r=>r[1]),['skip','skip','partial','success','failure','cancel']);
 assert.deepEqual(records.map(r=>r.outcome),['skipped','ignored','partial','success','failure','cancelled']);
});
