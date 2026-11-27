import test from 'node:test';
import assert from 'node:assert/strict';
import { withRequestCancellation } from '../src/protocol/requestCancellation.ts';

test('读取完成后外部取消不会再次取消已结束的请求', async () => {
  const controller = new AbortController(); let requestSignal;
  assert.equal(await withRequestCancellation(controller.signal, async signal => { requestSignal = signal; return 42; }), 42);
  controller.abort(); assert.equal(requestSignal.aborted, false);
});
test('外部取消仍覆盖读取响应体阶段', async () => {
  const controller = new AbortController();
  await assert.rejects(withRequestCancellation(controller.signal, signal => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    controller.abort(new Error('读取取消'));
  })), /读取取消/);
});
test('请求失败后也解除取消转发', async () => {
  const controller = new AbortController(); let requestSignal;
  await assert.rejects(withRequestCancellation(controller.signal, async signal => { requestSignal = signal; throw new Error('读取失败'); }), /读取失败/);
  controller.abort(); assert.equal(requestSignal.aborted, false);
});
test('已经取消的请求保留原取消原因', async () => {
  const controller = new AbortController(); controller.abort(new Error('已取消'));
  await assert.rejects(withRequestCancellation(controller.signal, async signal => { signal.throwIfAborted(); }), /已取消/);
});
