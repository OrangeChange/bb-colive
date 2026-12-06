import test from 'node:test';
import assert from 'node:assert/strict';
import { createTranslationQueue } from '../src/translation/queue.ts';
import { DEFAULT_TRANSLATION_SETTINGS } from '../src/translation/model.ts';
import { MsgType } from '../src/protocol/eventTypeCodes.ts';
test('翻译诊断区分请求、跨事件缓存和失败，不额外调用服务', async () => {
  const records = [];
  let calls = 0;
  const queue = createTranslationQueue({
    settings: () => ({ ...DEFAULT_TRANSLATION_SETTINGS, enabled: true, provider: 'gemini', source: 'zh-CN', target: 'ja' }),
    cached: () => undefined, save: () => {}, status: () => {},
    diagnostic: value => records.push(value),
    translate: async text => { calls++; if(text==='失败内容') throw Error('quota'); return '今日は休めますか？'; },
  });
  const event = (id, text='今天能休息吗？') => ({id,reactKey:id==='a'?'render-a':undefined,roomId:1,ts:1000,msgType:MsgType.Danmu,text});
  await queue.request(event('a'), 'ja');
  await queue.request(event('b'), 'ja');
  await queue.request(event('c','失败内容'), 'ja');
  assert.equal(calls,2);
  assert.ok(records.some(r=>r.action==='cache'&&r.outcome==='hit'&&r.eventId==='b'));
  assert.ok(records.some(r=>r.outcome==='failure'&&r.eventId==='c'&&r.errorClass==='quota'));
  assert.ok(records.some(r=>r.action==='complete'&&r.eventId==='render-a'));
});
