import test from 'node:test';
import assert from 'node:assert/strict';
import {createDebugEventFactory} from '../src/debug/debugEventFactory.ts';
import {createDebugRuntime} from '../src/debug/debugRuntime.ts';
import {createDebugEventConfig,createDebugViewerGroup} from '../src/debug/debugModel.ts';
import {validateDebugEvent} from '../src/debug/debugRunValidation.ts';
import {fixture} from './debugFixtures.mjs';
import {DEBUG_ROOM_ID} from '../src/debug/debugRoom.ts';

const sets=()=>[{id:'a',name:'A',order:'random',weight:100,messages:['你好','晚上好']},{id:'b',name:'B',order:'random',weight:100,messages:['主播','大家']}];
test('组合按各段独立抽取，生成笛卡尔组合而非只选一段',()=>{
 const e=createDebugEventConfig('chat','组合');
 for(const [randoms,expected] of [[[0,0],'你好主播'],[[0,.9],'你好大家'],[[.9,0],'晚上好主播'],[[.9,.9],'晚上好大家']]){
  let i=0;const f=createDebugEventFactory(()=>1000,()=>randoms[i++]??0);
  assert.equal(f.create(e,{contentMode:'compose',contentSets:sets()},undefined,[]).events[0].text,expected);
 }
});
test('批量空行不破坏SC候选与译文配对，复制配置的顺序游标彼此独立',()=>{
 const e=createDebugEventConfig('sc','SC'),f=createDebugEventFactory(()=>1000,()=>0);
 const data={contentMode:'sets',contentSets:[{...sets()[0],order:'sequential',messages:['第一句','','第二句'],translations:['one','','two']}]};
 const a=f.create(e,data,undefined,[]).events[0],b=f.create(e,data,undefined,[]).events[0];
 assert.deepEqual([a.text,a.sc.trans,b.text,b.sc.trans],['第一句','one','第二句','two']);
 const copy={...e,id:'copy'};assert.equal(f.create(copy,data,undefined,[]).events[0].text,'第一句');
});
test('组合段为空时阻止发送，不偷偷跳过；组合译文完整才拼接',()=>{
 const e=createDebugEventConfig('sc','SC'),data={contentMode:'compose',contentSets:sets().map(s=>({...s,translations:s.messages.map((_,i)=>s.id+i)}))};
 assert.equal(createDebugEventFactory(()=>1000,()=>0).create(e,data,undefined,[]).events[0].sc.trans,'a0b0');
 assert(validateDebugEvent({...e,data:{...data,contentSets:[...data.contentSets,{...sets()[0],id:'empty',messages:['']}]}}).length);
});
test('步骤明确指定观众取代事件默认观众组，不会取交集变成空集',()=>{
 const {config,preset}=fixture();const other=createDebugViewerGroup('另一组');other.id='other';other.count=2;other.nameTemplate='指定观众{序号}';config.groups.push(other);
 Object.assign(preset.steps[0],{overrideViewers:true,viewerGroupId:'other',viewerCount:1});
 const r=createDebugRuntime({set:()=>1,clear:()=>{}});r.enter();assert.deepEqual(r.start(config,preset),[]);
 assert.equal(r.getSnapshot().status,'completed');assert.match(r.getSnapshot().records[0].user.uname,/指定观众/);
});
test('两类审核原始结构可回到正式适配器所要求的房间，场次标识不取手填名称',()=>{
 const f=createDebugEventFactory(()=>100000,()=>0);
 for(const type of['coverAudit','contentAudit']){const e=f.create(createDebugEventConfig(type,type),{},undefined,[]).events[0];assert.equal(e.raw.data.room_id,DEBUG_ROOM_ID)}
 const e=f.create(createDebugEventConfig('liveStart','开播'),{sessionName:'用户旧名称',startedMinutesAgo:1},undefined,[]).events[0];
 assert.notEqual(e.liveIdentity.liveKey,'用户旧名称');assert.equal(e.liveIdentity.sourceLiveStartedAt,40000);
});
