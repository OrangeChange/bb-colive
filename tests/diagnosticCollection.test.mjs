import assert from 'node:assert/strict';
import { test } from 'node:test';

test('详细收集只接受选定范围，到期后结束且不恢复', async () => {
  const { createDiagnosticCollection } = await import('../src/diagnostics/collection.ts');
  let now = 1000;
  const collection = createDiagnosticCollection({ now: () => now });
  assert.equal(collection.accept('translation', 20), null);
  const started = collection.start(['translation'], 'room-1');
  assert.equal(collection.accept('translation', 20), started.id);
  assert.equal(collection.accept('live-control', 20), null);
  now = 301000;
  assert.equal(collection.accept('translation', 20), null);
  assert.equal(collection.snapshot().reason, 'timeout');
  assert.equal(createDiagnosticCollection({ now: () => now }).snapshot(), null);
});

test('详细收集容量截止不接受越界记录，结束后的结果只走日常', async () => {
  const { createDiagnosticCollection } = await import('../src/diagnostics/collection.ts');
  const collection = createDiagnosticCollection({ now: () => 1000 });
  collection.start(['scene'], 'room-1');
  assert.ok(collection.accept('scene', 32 * 1024 * 1024 - 1));
  assert.equal(collection.accept('scene', 2), null);
  assert.equal(collection.snapshot().reason, 'capacity');
  assert.equal(collection.accept('scene', 1), null);
});

test('包含现场的混合收集切房整次结束，独立直播控制不受影响', async () => {
  const { createDiagnosticCollection } = await import('../src/diagnostics/collection.ts');
  const collection = createDiagnosticCollection({ now: () => 1000 });
  collection.start(['scene', 'live-control'], 'room-1');
  collection.changeSession('room-2');
  assert.equal(collection.snapshot().reason, 'session-changed');
  collection.start(['live-control'], 'room-2');
  collection.changeSession('room-3');
  assert.equal(collection.snapshot().state, 'collecting');
  collection.stop('manual');
  assert.equal(collection.accept('live-control', 10), null);
});

test('空范围不能开始，活动收集不能被重新开始覆盖', async () => {
  const { createDiagnosticCollection } = await import('../src/diagnostics/collection.ts');
  const collection = createDiagnosticCollection();
  assert.throws(() => collection.start([], null), /scope/);
  const first = collection.start(['scene'], 'room-1');
  assert.throws(() => collection.start(['translation'], 'room-1'), /active/);
  assert.equal(collection.snapshot().id, first.id);
});
