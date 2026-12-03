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
