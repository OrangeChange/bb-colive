import test from 'node:test';
import assert from 'node:assert/strict';
import { createLatencyRecorder, latencyFields } from '../src/diagnostics/eventLatency.ts';

test('普通日志只汇总耗时，详细收集增加关联时序，不复制正文', () => {
  const records = []; let detailed = false;
  const recorder = createLatencyRecorder(r => records.push(r), () => detailed);
  const event = { id: 'e', roomId: 1, text: 'private', user: { uid: 'secret' }, deliveryTiming: { receivedAt: 100, adaptedAt: 120, queuedAt: 125, dispatchedAt: 180, connectionId: 'c' } };
  recorder.sample('receive-to-dispatch', 80, event);
  recorder.sample('receive-to-dispatch', 120, event);
  assert.equal(records.length, 0);
  recorder.flush();
  assert.equal(records.length, 1); assert.equal(records[0].durationMs, 100);
  assert.deepEqual(records[0].data, { count: 2, maxDurationMs: 120 });
  assert.equal(records[0].eventId, undefined);
  detailed = true; recorder.sample('receive-to-dispatch', 80, event); recorder.flush();
  assert.equal(records[1].eventId, 'e');
  assert.doesNotMatch(JSON.stringify(records), /private|secret/);
});

test('本机耗时与服务端时间独立，回看和缺少接收时间的事件不伪造延迟', () => {
  assert.deepEqual(latencyFields({ ts: 1 }, 200), {});
  assert.deepEqual(latencyFields({ ts: 999999, deliveryTiming: { receivedAt: 100, adaptedAt: 120, queuedAt: 125, dispatchedAt: 180 } }, 200), {
    receiveToAdaptMs: 20, queueWaitMs: 55, receiveToDispatchMs: 80, receiveToMountMs: 100,
  });
});

test('未满汇总周期时导出刷盘也包含最新耗时，普通记录不含正文', async () => {
  const { createDiagnosticContext, flushAllDiagnosticLogs } = await import('../src/diagnostics/diagnosticLogger.ts');
  const { recordEventDispatch } = await import('../src/diagnostics/latencyDiagnostics.ts');
  const lines = [], context = createDiagnosticContext({ sessionId: 'latency-export', invoke: async (_cmd, args) => { lines.push(args.lines); } });
  const now = Date.now();
  try {
    recordEventDispatch({ id: 'e', roomId: 1, text: 'private-content', deliveryTiming: { receivedAt: now - 80, adaptedAt: now - 70, queuedAt: now - 60, connectionId: 'c' } });
    await flushAllDiagnosticLogs();
    const records = lines.flatMap(block => block.trim().split('\n').filter(Boolean).map(line => JSON.parse(line)));
    assert.equal(records.filter(r => r.action === 'latency' && r.outcome === 'summary').length, 3);
    assert.ok(records.every(r => r.connectionId === 'c'));
    assert.doesNotMatch(lines.join('\n'), /private-content/);
  } finally { context.stop(); }
});

test('本机接收时序不进入档案事件，不修改输入事件', async () => {
  const { toArchiveEventInput } = await import('../src/archive/archiveEventMutations.ts');
  const event = { id: 'e', roomId: 1, msgType: 0, ts: 1, text: 'hello', deliveryTiming: { receivedAt: 2, adaptedAt: 3 } };
  const input = toArchiveEventInput({ kind: 'append', type: 'append', eventKey: 'e', event }, { sessionId: 's', roomId: 1, ordinal: 0, eventKey: 'e' });
  assert.equal(input.payload.deliveryTiming, undefined);
  assert.equal(event.deliveryTiming.receivedAt, 2);
});

test('多房间并行时，副窗口关联沿用事件所属连接而不是最后建立的连接', async () => {
  const { createDiagnosticContext } = await import('../src/diagnostics/diagnosticLogger.ts');
  const { withEventWindowDiagnosticContext } = await import('../src/windows/eventWindowDiagnostics.ts');
  const context = createDiagnosticContext({ sessionId: 'rooms', invoke: async () => {} });
  try {
    const first = context.nextConnectionId(); context.nextConnectionId();
    const event = { id: 'e', roomId: 1, deliveryTiming: { receivedAt: 1, adaptedAt: 2, connectionId: first } };
    assert.equal(withEventWindowDiagnosticContext(event, context).__renderDiagnostic.connectionId, first);
  } finally { context.stop(); }
});
