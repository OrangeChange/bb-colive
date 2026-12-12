import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventRemovalQueue } from '../src/windows/eventRemovalQueue.ts';

test('一次移除同批到期行，重复调度不延长退场且保留新事件', async () => {
  const old = {id:'old'}, other = {id:'second'}, incoming = {id:'incoming'};
  let rows = [old, other], updates = 0;
  const queue = createEventRemovalQueue(due => {
    rows = rows.filter(row => !due.has(row));
    updates++;
  });
  queue.add(rows, 10);
  queue.add([old], 200);
  assert.equal(queue.has(old), true);
  rows = [...rows, incoming];
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(rows, [incoming]);
  assert.equal(queue.has(old), false);
  assert.equal(updates, 1);
});

test('切房取消退场，原房间计时不再影响新列表', async () => {
  const queue = createEventRemovalQueue(() => assert.fail('不应移除新房间的行'));
  queue.add(['a'], 10);
  queue.clear();
  assert.equal(queue.has('a'), false);
  await new Promise(resolve => setTimeout(resolve, 25));
});
