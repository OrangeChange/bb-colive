import test from "node:test";
import assert from "node:assert/strict";
let createObsMessageGate, obsSamplePreferences;
try {
  ({ createObsMessageGate, obsSamplePreferences } =
    await import("../src/obs/obsBrowserState.ts"));
} catch (e) {
  if (e.code !== "ERR_MODULE_NOT_FOUND") throw e;
}
test("同一连接拒绝旧序号，重连后的完整快照重建序号基准", () => {
  assert.equal(typeof createObsMessageGate, "function");
  const gate = createObsMessageGate();
  assert.equal(gate.accept("same", 30), true);
  assert.equal(gate.accept("same", 2), false);
  gate.reset();
  assert.equal(gate.accept("same", 1), true);
});
test("静态样例不被正式到期设置裁空，也不改变原设置", () => {
  assert.equal(typeof obsSamplePreferences, "function");
  const original = { eventExpiry: { enabled: true, seconds: 3 } };
  const sample = obsSamplePreferences(original);
  assert.equal(sample.eventExpiry.enabled, false);
  assert.equal(original.eventExpiry.enabled, true);
});

import { diffObsState, applyObsDelta } from '../src/obs/obsProtocol.ts';

test('增量复用未变行，正确回放撤回、调序、退场和翻译更新', () => {
  const initial = { type: 'state', identity: 'room', sequence: 1, snapshot: {css:'css'},
    events: [{id:'a'}, {id:'b'}, {id:'c'}], userNicknames: {}, sticky: [], translation: {results:{}}, animatedRemovalKeys: [] };
  const next = { ...initial, sequence: 2, userNicknames: {}, animatedRemovalKeys:['a'],
    events:[{id:'c'}, {id:'b', danmuDeleted:true}, {id:'d'}], translation:{results:{b:'译文'}} };
  const delta = JSON.parse(JSON.stringify(diffObsState(initial, next)));
  assert.deepEqual(delta.rows, [2,next.events[1],next.events[2]]);
  assert.deepEqual(Object.keys(delta.changes).sort(), ['animatedRemovalKeys','translation']);
  const restored = applyObsDelta(initial, delta);
  assert.deepEqual(restored, next);
  assert.equal(restored.events[0], initial.events[2]);
  assert.equal(diffObsState(restored,next), null);
  assert.equal(applyObsDelta(undefined,delta), undefined);
  assert.equal(applyObsDelta({...initial,identity:'room2'},delta), undefined);
  assert.equal(applyObsDelta(initial,{...delta,sequence:3}), undefined);
  const empty = {...next,sequence:3,events:[],immediateRemovalKeys:['b','c','d'],animatedRemovalKeys:[]};
  assert.deepEqual(applyObsDelta(restored,diffObsState(restored,empty)), empty);
});
