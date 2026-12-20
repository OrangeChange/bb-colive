import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
let server,flow;
test.before(async()=>{server=await createServer({configFile:false,server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}});flow=await server.ssrLoadModule('/src/liveControl/flow.ts')});
test.after(()=>server?.close());
test('差额启动只跳过无参数可确认路径的软件，不把浏览器或快捷方式误认为已启动',()=>{const running=[{target:'C:\\Apps\\A.exe'}];assert.equal(flow.isAlreadyRunning({kind:'application',target:'c:/apps/a.exe',args:''},running),true);for(const item of [{kind:'url',target:'https://example.com',args:''},{kind:'application',target:'c:/apps/a.exe',args:'--profile other'},{kind:'application',target:'c:/a.lnk',resolvedPath:'c:/apps/a.exe',args:''}])assert.equal(flow.isAlreadyRunning(item,running),false)});
test('已运行项不消耗延迟，取消后不再启动后续项',async()=>{let waits=0,launches=[],cancelled=false;const items=[{id:'a',enabled:true,kind:'application',target:'a.exe',args:'',delaySeconds:9},{id:'b',enabled:true,kind:'application',target:'b.exe',args:'',delaySeconds:2},{id:'c',enabled:true,kind:'application',target:'c.exe',args:'',delaySeconds:0}];await flow.executeLaunchItems(items,{running:[{target:'a.exe'}],cancelled:()=>cancelled,wait:async()=>{waits++;cancelled=true},launch:async i=>{launches.push(i.id)},progress:()=>{}});assert.equal(waits,1);assert.deepEqual(launches,[])});
test('启动失败继续后续项',async()=>{const seen=[];await flow.executeLaunchItems(['a','b','c'].map(id=>({id,target:id+'.exe',enabled:true,kind:'application',args:'',delaySeconds:0})),{running:[],cancelled:()=>false,wait:async()=>{},launch:async i=>{seen.push(i.id);if(i.id==='b')throw Error('failed')},progress:()=>{}});assert.deepEqual(seen,['a','b','c'])});
test('空预设默认一批',()=>assert.deepEqual(flow.normalizeLaunchBatches({items:[]}),[{id:'default',itemIds:[],waitSeconds:0}]));
test('恢复推流设置仅比较本次写入的字段，保留OBS返回的默认字段',()=>{
 const written={streamServiceType:'rtmp_custom',streamServiceSettings:{server:'rtmp://live/',key:'private',use_auth:false}};
 assert.equal(flow.sameService({streamServiceType:'rtmp_custom',streamServiceSettings:{key:'private',server:'rtmp://live/',use_auth:false,bwtest:false}},written),true);
 assert.equal(flow.sameService({streamServiceType:'rtmp_custom',streamServiceSettings:{server:'rtmp://else/',key:'private',use_auth:false}},written),false);
});
test('新启动OBS的连接最多等待45秒，普通连接不重试',async()=>{
 let now=0,attempts=0,waits=0;
 await assert.rejects(flow.connectObsWhenReady(async()=>{attempts++;throw Error('not ready')},{started:true,check:()=>{},now:()=>now,wait:async ms=>{waits++;now+=ms}}),/not ready/);
 assert.equal(now,45000);assert.equal(attempts,91);assert.equal(waits,90);
 attempts=0;await assert.rejects(flow.connectObsWhenReady(async()=>{attempts++;throw Error('not ready')},{started:false,check:()=>{},now:()=>0,wait:async()=>{throw Error('must not wait')}}),/not ready/);assert.equal(attempts,1);
});

test('批内并行并在全部完成后等待下一批，同批重复exe不双启',async()=>{const events=[];const items=['a','b','duplicate','c'].map(id=>({id,name:id,target:(id==='duplicate'?'a':id)+'.exe',enabled:true,kind:'application',args:'',delaySeconds:0}));await flow.executeLaunchBatches({id:'p',name:'p',items,batches:[{id:'one',itemIds:['a','b','duplicate'],waitSeconds:0},{id:'two',itemIds:['c'],waitSeconds:3}]},{running:[],cancelled:()=>false,wait:async n=>events.push('wait:'+n),launch:async i=>{events.push('start:'+i.id);await Promise.resolve();events.push('end:'+i.id)},progress:()=>{}});assert.deepEqual(events,['start:a','start:b','end:a','end:b','wait:3','start:c','end:c'])});
test('批内取消不启动后续项或后续批',async()=>{let cancelled=false;const seen=[];const items=['a','b','c'].map(id=>({id,name:id,target:id+'.exe',enabled:true,kind:'application',args:'',delaySeconds:0}));await flow.executeLaunchBatches({id:'p',name:'p',items,batches:[{id:'one',itemIds:['a','b'],waitSeconds:0},{id:'two',itemIds:['c'],waitSeconds:0}]},{running:[],cancelled:()=>cancelled,wait:async()=>{},launch:async i=>{seen.push(i.id);cancelled=true},progress:()=>{}});assert.deepEqual(seen,['a'])});
test('旧预设按原清单顺序保留逐项延迟',()=>assert.deepEqual(flow.normalizeLaunchBatches({items:[{id:'a',delaySeconds:4},{id:'b',delaySeconds:2}]}),[{id:'a',itemIds:['a'],waitSeconds:4},{id:'b',itemIds:['b'],waitSeconds:2}]));

test('前批exe失败后后批相同exe仍尝试启动',async()=>{const calls=[],items=['a','b'].map(id=>({id,name:id,target:'same.exe',kind:'application',args:'',enabled:true,delaySeconds:0}));await flow.executeLaunchBatches({id:'p',name:'p',items},{running:[],cancelled:()=>false,wait:async()=>{},launch:async i=>{calls.push(i.id);if(i.id==='a')throw Error('failed')},progress:()=>{}});assert.deepEqual(calls,['a','b'])});

test('显式空批及全部已运行的批次仍执行配置等待',async()=>{const waits=[];await flow.executeLaunchBatches({id:'p',name:'p',items:[{id:'a',name:'a',target:'a.exe',kind:'application',args:'',enabled:true,delaySeconds:0}],batches:[{id:'empty',itemIds:[],waitSeconds:2},{id:'running',itemIds:['a'],waitSeconds:3}]},{running:[{name:'a',target:'a.exe',kind:'application'}],cancelled:()=>false,wait:async seconds=>waits.push(seconds),launch:async()=>{throw Error('must skip')},progress:()=>{}});assert.deepEqual(waits,[2,3])});

test('OBS 已监听但场景加载超过 15 秒，首次就绪即完成连接',async()=>{
 let now=0;
 await flow.connectObsWhenReady(async()=>{if(now<19500)throw Error('not ready')},
  {started:true,check:()=>{},now:()=>now,wait:async ms=>{now+=ms}});
 assert.equal(now,19500);
});
