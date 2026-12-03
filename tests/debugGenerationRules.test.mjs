import test from 'node:test';
import assert from 'node:assert/strict';
import { createDebugEventFactory } from '../src/debug/debugEventFactory.ts';
import { createDebugEventConfig } from '../src/debug/debugModel.ts';
import { MsgType } from '../src/protocol/eventTypeCodes.ts';
import { createDebugRuntime } from '../src/debug/debugRuntime.ts';
import { fixture } from './debugFixtures.mjs';
import { debugInsights } from '../src/debug/debugInsights.ts';
import { validateDebugEvent } from '../src/debug/debugRunValidation.ts';
import { debugRecordContent } from '../src/debug/panel/recordSummary.ts';
const person={uid:'u',uname:'观众',guardLevel:0};
const config=(type,data={})=>({...createDebugEventConfig(type,type),data});
const record=(c,event)=>({id:event.id,eventId:c.id,type:c.type,stepId:'s',round:1,events:[event],data:c.data,user:event.user,sourceIds:[],eventName:c.name});
test('候选金额与内容逐次抽取并写入正式SC成分',()=>{
 let n=0; const f=createDebugEventFactory(()=>1000000,()=>[0,.99][n++%2]);
 const c=config('sc',{text:'谢谢',rules:{scPrice:{mode:'candidates',order:'sequential',values:[{value:30,weight:1},{value:100,weight:1}]}}});
 const a=f.create(c,c.data,person,[]).events[0],b=f.create(c,c.data,person,[]).events[0];
 assert.deepEqual([a.sc.price,b.sc.price],[30,100]);assert.equal(a.text,a.sc.message);
});
test('开播时间进入主播卡消费的场次身份，下播关联同一场次',()=>{
 const f=createDebugEventFactory(()=>1000000,()=>0),c=config('liveStart',{startedMinutesAgo:2});
 const e=f.create(c,c.data,undefined,[]).events[0];assert.equal(e.liveIdentity.sourceLiveStartedAt,880000);assert.equal(e.ts,880000);
 const end=config('liveEnd');const result=f.create(end,end.data,undefined,[record(c,e)],undefined,undefined,[],1);
 assert.equal(result.events[0].liveIdentity.sourceLiveStartedAt,880000);assert.deepEqual(result.sourceIds,[e.id]);
});
test('连续活动依次开奖，不反复命中同一场且保留红包类型和奖项',()=>{
 const f=createDebugEventFactory(()=>1000000,()=>0),c=config('pocketStart',{rpType:2,totalPrice:10,awards:[{id:'g',giftId:2,name:'花',min:2,max:2,price:1,weight:1}]});
 const a=f.create(c,c.data,person,[],undefined,undefined,[person],1).events[0],b=f.create(c,c.data,person,[],undefined,undefined,[person],1).events[0];
 assert.equal(a.pocket.rpType,2);assert.equal(a.lottery.awardNum,0);
 const rows=[record(c,a),record(c,b)],w=config('pocketAward',{winnerSource:'all',winnerCountMode:'custom',winnerCount:1,sourcePolicy:'oldest'});
 const r=f.create(w,w.data,undefined,rows,undefined,undefined,[person],1);assert.equal(r.events[0].lottery.id,a.lottery.id);assert.deepEqual(r.events[0].lottery.awards,a.lottery.awards);
 rows.push(record(w,r.events[0]));const s=f.create(w,w.data,undefined,rows,undefined,undefined,[person],1);assert.equal(s.events[0].lottery.id,b.lottery.id);
});
test('弹幕撤回数量作用于不同的已有消息',()=>{
 const f=createDebugEventFactory(()=>1000,()=>0),c=config('chat',{text:'a'}),rows=[];
 for(let i=0;i<3;i++)rows.push(record(c,f.create(c,c.data,person,rows,undefined,undefined,[person],1).events[0]));
 const d=config('recall',{deleteCount:2,deleteMode:'count'}),r=f.create(d,d.data,undefined,rows,undefined,undefined,[person],1);
 assert.equal(r.events.length,2);assert.equal(new Set(r.events.map(e=>e.recallTarget)).size,2);
});
test('封面与内容审核保留独立来源',()=>{
 const f=createDebugEventFactory(),a=config('coverAudit'),b=config('contentAudit');
 assert.equal(f.create(a,a.data,undefined,[]).events[0].raw.cmd,'COVER_AUDIT_STATUS_CHANGED');
 assert.equal(f.create(b,b.data,undefined,[]).events[0].raw.cmd,'ROOM_CONTENT_AUDIT_REPORT');
});
test('资料更新和活动结束走状态通路，不伪造消息',()=>{
 const f=createDebugEventFactory(()=>10000,()=>0),c=config('guardProfile',{roomGuardCount:1234,achievement:1000});
 const r=f.create(c,c.data,undefined,[]);assert.equal(r.events.length,0);assert.equal(r.updates[0].state.roomGuardProfile.guardCount,1234);
 const rank=config('rankSnapshot',{rankSize:1});const rr=f.create(rank,rank.data,undefined,[],undefined,undefined,[person]);assert.equal(rr.updates[0].update.list.length,1);
});
test('人数候选不足时不部分任命，也不修改后续观众身份',()=>{
 const {config:c}=fixture(['adminAdd','chat']);c.groups[0].count=2;c.events[0].data.targetCount=1;c.events[0].data.rules={targetCount:{mode:'candidates',values:[{value:3,weight:1}]}};
 const r=createDebugRuntime();r.enter();assert.ok(r.sendOne(c,c.events[0].id).length);assert.equal(r.getSnapshot().records.length,0);assert.ok(r.getAudience().every(x=>!x.isAdmin));
});
test('未设置参与礼物时，非礼物记录不能被匹配为送礼参与者',()=>{
 const f=createDebugEventFactory(()=>1000,()=>0),c=config('lotteryStart'),e=f.create(c,c.data,undefined,[]).events[0],chat=config('chat',{text:'任意'}),m=f.create(chat,chat.data,person,[]).events[0];
 const w=config('lotteryAward',{winnerSource:'participants',participantFilter:'gift'}),r=f.create(w,w.data,undefined,[record(c,e),record(chat,m)],undefined,undefined,[person],1);assert.equal(r.events[0].lottery.winners.length,0);
});
test('榜单快照保留已收到的房间标题、在线人数和开播时间',()=>{
 const f=createDebugEventFactory(()=>1000000,()=>0),rows=[];
 for(const [type,data] of [['roomChange',{roomTitle:'标题',parentArea:'生活',area:'日常'}],['online',{value:123}],['liveStart',{startedMinutesAgo:1}],['rankSnapshot',{rankSize:1}]]){const c=config(type,data),result=f.create(c,c.data,undefined,rows,undefined,undefined,[person],1);rows.push({...record(c,result.events[0]??{id:type}),events:result.events,updates:result.updates});}
 const s=debugInsights({records:rows});assert.equal(s.overview.title,'标题');assert.equal(s.overview.viewers,123);assert.equal(s.overview.startedAt,940000);assert.equal(s.overview.liveStatus,1);
});
test('金额按整分抽取，隐藏的时长规则不阻断按金额发送',()=>{
 const f=createDebugEventFactory(()=>1000000,()=>.999),c=config('sc',{text:'支持',scDurationMode:'amount',rules:{scPrice:{mode:'range',min:.28,max:.29},duration:{mode:'range',min:20,max:1}}});
 assert.deepEqual(validateDebugEvent(c),[]);assert.equal(f.create(c,c.data,person,[]).events[0].sc.price,.29);
});
test('大航海榜先筛身份再取人数，只更新大航海不发送在线榜更新',()=>{
 const f=createDebugEventFactory(),c=config('rankSnapshot',{rankKind:'guard',rankSize:1});const r=f.create(c,c.data,undefined,[],undefined,undefined,[person,{...person,uid:'guard',guardLevel:1}]);
 assert.equal(r.updates.some(x=>x.kind==='rank'),false);assert.equal(r.updates[0].guard.users[0].uid,'guard');
});
test('部分中奖名单不掩盖红包奖品总量不足',()=>{
 const {config:c}=fixture(['pocketStart','pocketAward']);c.events[0].data.awards=[{id:'g',giftId:1,name:'奖品',min:2,max:2,price:1,weight:1}];c.events[1].data={winnerSource:'all',winnerCountMode:'custom',winnerCount:5,partialWinners:true,receivedCount:1};
 const r=createDebugRuntime();r.enter();assert.deepEqual(r.sendOne(c,c.events[0].id),[]);assert.equal(r.sendOne(c,c.events[1].id)[0].key,'debugPanel.issue.prizesInsufficient');assert.equal(r.getSnapshot().records.length,1);
});
test('各类数值候选写入对应正式成分',()=>{
 const cases=[
  ['like','likeCount',7,{},e=>e.likeCount],
  ['sc','duration',120,{},e=>e.sc.duration],
  ['guard','guardCount',3,{},e=>e.guard.count],
  ['honor','honorCount',1000,{},e=>e.honor.threshold],
  ['lotteryStart','awardCount',3,{},e=>e.lottery.awardNum],
  ['pocketStart','totalPrice',12,{},e=>e.lottery.totalPrice/1000],
  ['block','blockMinutes',2,{blockPeriod:'custom'},e=>(e.roomBlock.expiresAt-1000000)/60000],
  ['silentOn','minimumLevel',25,{silentType:'level'},e=>e.roomSilent.level],
  ['silentOn','silentMinutes',2,{},e=>(e.roomSilent.second-1000)/60],
  ['liveStart','startedMinutesAgo',2,{},e=>(1000000-e.liveIdentity.sourceLiveStartedAt)/60000],
  ['lock','lockMinutes',3,{},e=>(e.roomLock.endsAt-1000000)/60000],
  ...['watched','online','rankCount','likes','fans','fansClub'].map(type=>[type,'value',456,{},e=>e.stats[type]]),
 ];
 for(const [type,field,value,extra,read] of cases){const f=createDebugEventFactory(()=>1000000,()=>0),c=config(type,{...extra,rules:{[field]:{mode:'candidates',values:[{value,weight:100}]}}});assert.equal(read(f.create(c,c.data,person,[],undefined,undefined,[person]).events[0]),value,type+'.'+field);}
});
test('撤销房管只选择现有房管，没有目标时不伪造撤销',()=>{
 const {config:c}=fixture(['adminRemove']);const r=createDebugRuntime();r.enter();assert.ok(r.sendOne(c,c.events[0].id).length);assert.equal(r.getSnapshot().records.length,0);
});
test('荣誉播报使用配置中的主播身份和头像',()=>{
 const f=createDebugEventFactory(),c=config('honor'),anchor={...person,uid:'anchor',uname:'测试主播甲',isAnchor:true,avatar:'https://example.org/face.png'};
 const e=f.create(c,c.data,undefined,[],undefined,undefined,[anchor]).events[0];assert.equal(e.broadcaster.uname,anchor.uname);assert.ok(e.honor.firstLine.includes(anchor.uname));
});
test('红包开始与管理通知不带其他类型的默认正文或倒计时',()=>{
 const f=createDebugEventFactory(()=>1000,()=>0),p=config('pocketStart'),b=config('block'),s=config('silentOn');
 const pocket=f.create(p,p.data,person,[]).events[0];assert.equal(pocket.lottery.awardName,'');assert.equal(pocket.lottery.maxTime,undefined);
 assert.equal(f.create(b,b.data,person,[]).events[0].text,'被禁言/封禁');assert.equal(f.create(s,s.data,undefined,[]).events[0].text,'已开启房间禁言');
});
test('统计与红包摘要直接呈现实际数值和金额',()=>{
 const f=createDebugEventFactory(()=>1000,()=>0),c=config('online',{value:432}),p=config('pocketStart',{totalPrice:12});
 assert.equal(debugRecordContent(record(c,f.create(c,c.data,undefined,[]).events[0])).text,'432');assert.equal(debugRecordContent(record(p,f.create(p,p.data,person,[]).events[0])).amount,12);
});
