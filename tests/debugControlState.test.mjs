import test from "node:test";
import assert from "node:assert/strict";
import * as protocol from "../src/debug/debugControlProtocol.ts";
test("window state updates replace the last in-flight record instead of losing later combo events", () => {
  assert.equal(typeof protocol.applyDebugControlState, "function");
  const previous = {
    ...protocol.emptyDebugRuntimeState(),
    records: [{ id: "one", events: [{ id: "gift-1" }] }],
  };
  const message = {
    state: { ...protocol.emptyDebugRuntimeState(), eventCount: 2 },
    offset: 0,
    reset: false,
    records: [{ id: "one", events: [{ id: "gift-1" }, { id: "gift-2" }] }],
  };
  const next = protocol.applyDebugControlState(previous, message);
  assert.equal(next.records.length, 1);
  assert.equal(next.records[0].events.length, 2);
  assert.equal(previous.records[0].events.length, 1);
});

 test("纯运行状态变化复用记录，增量追加保留已有记录对象", () => {
  const previous = { ...protocol.emptyDebugRuntimeState(), records: [{ id: "one", events: [] }] };
  const next = protocol.applyDebugControlState(previous, { state: { ...protocol.emptyDebugRuntimeState(), sent: 1 }, offset: 1, reset: false, records: [] });
  assert.equal(next.records, previous.records);
  const appended = protocol.applyDebugControlState(next, { state: next, offset: 1, reset: false, records: [{ id: "two", events: [] }] });
  assert.equal(appended.records[0], previous.records[0]);
  assert.equal(previous.records.length, 1);
  assert.equal(appended.records.length, 2);
});
