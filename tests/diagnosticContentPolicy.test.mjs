import assert from 'node:assert/strict';
import { test } from 'node:test';

test('日常记录保留结果关联但不保存正文、地址或原始对象', async () => {
  const { sanitizeDiagnosticRecord } = await import('../src/diagnostics/contentPolicy.ts');
  const value = sanitizeDiagnosticRecord({ kind: 'render', eventId: 'event-1', action: 'update', text: '私人正文', imgs: ['https://example.com/a?token=secret'], data: { token: 'secret', count: 2, text: '私人正文', raw: { uid: 42 } } }, false);
  assert.equal(value.eventId, 'event-1');
  assert.equal(value.action, 'update');
  assert.equal(value.data.count, 2);
  for (const forbidden of ['私人正文', 'example.com', 'secret', 'uid']) assert.ok(!JSON.stringify(value).includes(forbidden));
});

test('详细内容按字段选择，凭据与路径在写入前排除', async () => {
  const { sanitizeDiagnosticRecord } = await import('../src/diagnostics/contentPolicy.ts');
  const value = sanitizeDiagnosticRecord({ kind: 'source', text: '验收正文', token: 'secret', data: { content: '消息', authorization: 'Bearer secret', path: 'C:/Users/Orange/private', arbitrary: { secret: 'secret' } } }, true);
  assert.equal(value.text, '验收正文');
  assert.equal(value.data.content, '消息');
  for (const forbidden of ['secret', 'Orange', 'arbitrary']) assert.ok(!JSON.stringify(value).includes(forbidden));
});

test('详细字段超过8KiB时截断并标注，不破坏关联', async () => {
  const { sanitizeDiagnosticRecord } = await import('../src/diagnostics/contentPolicy.ts');
  const value = sanitizeDiagnosticRecord({ eventId: 'e1', text: '中'.repeat(9000) }, true);
  assert.equal(value.eventId, 'e1');
  assert.ok(Buffer.byteLength(value.text) <= 8192);
  assert.ok(value.truncatedFields.some(item => item.field === 'text' && item.originalBytes === 27000));
});

test('超大结构摘要保持单条上限且不递归重试', async () => {
  const { sanitizeDiagnosticRecord } = await import('../src/diagnostics/contentPolicy.ts');
  const value = sanitizeDiagnosticRecord({ eventId: 'e1', data: Array.from({length: 100}, () => ({ model: 'a'.repeat(8192) })) }, false);
  assert.equal(value.eventId, 'e1');
  assert.equal(value.truncated, true);
  assert.ok(Buffer.byteLength(JSON.stringify(value)) <= 65536);
});

test('窗口布局与功能结果结构字段不会被正文过滤误删',async()=>{
 const {sanitizeDiagnosticRecord}=await import('../src/diagnostics/contentPolicy.ts');
 const data={windowWidth:480,windowHeight:720,devicePixelRatio:1.5,eventListScrollTop:120,eventRows:12,visibleEventRows:8,scaleEventWidth:0.8,incremental:true,sourceLength:30,visibleCount:20};
 assert.deepEqual(sanitizeDiagnosticRecord({data},false).data,data);
});
