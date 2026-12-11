import test from "node:test";
import assert from "node:assert/strict";
import {
  createDebugControlHandler,
  emptyDebugRuntimeState,
} from "../src/debug/debugControlProtocol.ts";
test("only the connected main runtime executes window commands", () => {
  let state = emptyDebugRuntimeState(),
    calls = [];
  const runtime = {
      getSnapshot: () => state,
      start: (c, p) => (calls.push(["start", c, p]), []),
      sendOne: (c, id) => (calls.push(["one", id]), []),
      pause: () => calls.push(["pause"]),
      resume: () => calls.push(["resume"]),
      end: () => calls.push(["end"]),
    },
    handle = createDebugControlHandler(runtime);
  assert.equal(
    handle({ type: "start", config: {}, preset: {} })[0].key,
    "debugPanel.issue.notConnected",
  );
  assert.equal(calls.length, 0);
  state = { ...state, connected: true };
  const config = { id: "c" },
    preset = { id: "p" };
  handle({ type: "start", config, preset });
  handle({ type: "pause" });
  handle({ type: "resume" });
  handle({ type: "send-one", config, eventId: "message" });
  handle({ type: "end" });
  assert.deepEqual(
    calls.map((c) => c[0]),
    ["start", "pause", "resume", "one", "end"],
  );
  assert.equal(calls[0][1], config);
  state = { ...state, connected: false };
  handle({ type: "resume" });
  assert.equal(calls.length, 5);
  assert.deepEqual(handle({ type: "state" }), []);
});

 test("过期命令不会在准备完成后启动测试", () => {
  let started = false;
  const handler = createDebugControlHandler({ getSnapshot: () => ({ connected: true }), start: () => { started = true; return []; } });
  assert.deepEqual(handler({ type: "start" }, Date.now() - 1), [{ key: "debug.commandTimeout" }]);
  assert.equal(started, false);
});
