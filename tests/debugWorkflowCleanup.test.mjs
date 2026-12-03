import test from 'node:test';
import assert from 'node:assert/strict';
import {createDefaultDebugLibrary, saveDebugConfig, saveDebugPreset, loadDebugLibrary} from '../src/debug/debugLibrary.ts';
import {createDebugEventConfig, createDebugStep} from '../src/debug/debugModel.ts';
import {toClosedState} from '../src/stores/connectionState.ts';
import {DEBUG_ROOM_ID} from '../src/debug/debugRoom.ts';

const storage=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}};

test('断开调试清除房间和直播身份，真实直播间仍保留上下文',()=>{
  const real={status:'connected',roomId:645306,liveStatus:1,title:'原标题'};
  assert.equal(toClosedState(real).roomId,645306);
  const closed=toClosedState({...real,roomId:DEBUG_ROOM_ID,anchorName:'调试模式'});
  assert.equal(closed.status,'closed');
  assert.equal(closed.roomId,undefined);
  assert.equal(closed.anchorName,undefined);
  assert.equal(closed.liveStatus,undefined);
});

test('保存删除后的配置清理所有对应发送安排，保留其他配置与预设设置',()=>{
  const s=storage(),l=createDefaultDebugLibrary(),c=l.configs[0];
  c.events=c.events.filter(e=>e.type==='chat');
  saveDebugConfig(c,s);
  const a={...l.presets[0],id:'a',configId:c.id,requirements:[],steps:[{...createDebugStep('发送'),events:c.events.map(e=>({id:e.id,eventId:e.id,count:7,weight:100}))}]};
  const b={...a,id:'b',name:'另一安排',repeats:3};
  saveDebugPreset(a,s);saveDebugPreset(b,s);
  const other={...c,id:'other',name:'另一配置'};saveDebugConfig(other,s);
  const independent={...a,id:'independent',configId:other.id};saveDebugPreset(independent,s);
  saveDebugConfig({...c,events:c.events.slice(0,1)},s);
  const after=loadDebugLibrary(s);
  for(const id of ['a','b'])assert.deepEqual(after.presets.find(p=>p.id===id).steps[0].events.map(e=>e.eventId),[c.events[0].id]);
  assert.equal(after.presets.find(p=>p.id==='b').repeats,3);
  assert.deepEqual(after.presets.find(p=>p.id==='independent'),independent);
});

test('删除消息来源时移除失效的后续发送项，保留无关发送和等待',()=>{
  const s=storage(),l=createDefaultDebugLibrary(),base=l.configs[0];
  const sc=createDebugEventConfig('sc','SC'),del=createDebugEventConfig('scDelete','删除SC'),chat=createDebugEventConfig('chat','聊天');
  const c={...base,events:[sc,del,chat]};saveDebugConfig(c,s);
  const from={...createDebugStep('SC来源'),id:'from',events:[{id:'s',eventId:sc.id,count:1,weight:100}]};
  const next={...createDebugStep('后续'),events:[{id:'d',eventId:del.id,count:1,weight:100,sourceStepId:from.id},{id:'c',eventId:chat.id,count:2,weight:100}]};
  const wait={...createDebugStep('等待'),kind:'wait',events:[]};
  saveDebugPreset({...l.presets[0],configId:c.id,steps:[from,wait,next],requirements:[]},s);
  saveDebugConfig({...c,events:[del,chat]},s);
  const p=loadDebugLibrary(s).presets[0];
  assert.deepEqual(p.steps.map(s=>s.name),['等待','后续']);
  assert.deepEqual(p.steps[1].events.map(e=>e.eventId),[chat.id]);
});

test('删除来源清理多层回复链，并保留仍有发送来源的分支',()=>{
  const s=storage(),l=createDefaultDebugLibrary(),base=l.configs[0];
  const a=createDebugEventConfig('chat','A'),b=createDebugEventConfig('reply','B'),c=createDebugEventConfig('reply','C'),independent=createDebugEventConfig('chat','独立');
  b.data={...b.data,sourceEventId:a.id};c.data={...c.data,sourceEventId:b.id};
  const config={...base,events:[a,b,c,independent]};saveDebugConfig(config,s);
  const step={...createDebugStep('链路'),mode:'ordered',events:config.events.map(e=>({id:e.id,eventId:e.id,count:1,weight:100}))};
  saveDebugPreset({...l.presets[0],configId:config.id,steps:[step],requirements:[]},s);
  saveDebugConfig({...config,events:[b,c,independent]},s);
  assert.deepEqual(loadDebugLibrary(s).presets[0].steps[0].events.map(e=>e.eventId),[independent.id]);
});
