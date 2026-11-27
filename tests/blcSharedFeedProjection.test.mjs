import test from 'node:test';
import assert from 'node:assert/strict';
import { projectBlivechatSharedEvent } from '../src/compat/blivechat/sharedFeedProjection.ts';
import { MsgType } from '../src/protocol/eventTypeCodes.ts';

test('原版金额按来源保留两位、一位或零位最低小数位，免费礼物保留原描述', () => {
  const event={id:'sc',roomId:1,msgType:MsgType.SuperChat,ts:1700000000000,user:{uid:'1',uname:'观众'}};
  for(const [price,text] of [[2,'CN¥2.00'],[30,'CN¥30.0'],[100,'CN¥100']]) assert.equal(projectBlivechatSharedEvent({...event,sc:{price,message:'支持'}},1).priceText,text);
  assert.equal(projectBlivechatSharedEvent({...event,msgType:MsgType.Gift,gift:{name:'辣条',count:2,total:200,coinType:'silver'}},1).priceText,'辣条x2');
});

test('原版会员使用来源运行时的会员标题，保留原始开通事实', () => {
  const event = { id: 'guard', roomId: 1, msgType: MsgType.GuardBuy, ts: 1700000000000, user: { uid: '1', uname: '观众' }, guard: { level: 1, count: 1, unit: '月', action: '开通' } };
  assert.equal(projectBlivechatSharedEvent(event, 1).membershipTitle, '新会员');
  assert.equal(event.guard.action, '开通');
});

test('原版合并弹幕显示计数且不修改原始正文', () => {
  const event = { id: 'text', roomId: 1, msgType: MsgType.Danmu, ts: 1700000000000, user: { uid: '1', uname: '观众' }, text: '你好', danmuRepeatCount: 5 };
  assert.equal(projectBlivechatSharedEvent(event, 1).contentParts.map(part => part.text).join(''), '你好 ×5');
  assert.equal(event.text, '你好');
});
