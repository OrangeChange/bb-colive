import { fixture } from "./debugFixtures.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEBUG_ROOM_ID,
  isDebugInput,
  isDebugRoom,
} from "../src/debug/debugRoom.ts";
import {
  createDebugGenerator,
  defaultDebugRules,
} from "../src/debug/debugGenerator.ts";
import { createDebugRuntime } from "../src/debug/debugRuntime.ts";
test("0000 is exact and has a separate positive room identity", () => {
  assert(isDebugInput(" 0000 "));
  assert(!isDebugInput("0"));
  assert(!isDebugInput("00000"));
  assert(isDebugRoom(DEBUG_ROOM_ID));
  assert(!isDebugRoom(645306));
});
test("rules reuse viewers and create formal gifts, SC and guard events", () => {
  let time = 100;
  const generate = createDebugGenerator(
    () => 0,
    () => ++time,
  );
  const rules = {
    ...defaultDebugRules,
    viewers: 2,
    types: ["danmu"],
    messages: ["点歌 测试"],
  };
  const a = generate(rules),
    b = generate(rules);
  assert.equal(a.roomId, DEBUG_ROOM_ID);
  assert.equal(a.user.uid, b.user.uid);
  assert.equal(a.text, "点歌 测试");
  assert.notEqual(a.id, b.id);
  for (const [type, msgType] of [
    ["gift", 1],
    ["sc", 2],
    ["guard", 3],
  ]) {
    const e = generate({ ...rules, types: [type] });
    assert.equal(e.msgType, msgType);
    assert(e.user.uid);
    assert(e.gift || e.sc || e.guard);
  }
});
test("disconnect and stale scheduled callback cannot emit or resume", () => {
  let tick;
  const clock = { set: (fn) => ((tick = fn), 1), clear: () => {} };
  const runtime = createDebugRuntime(clock);
  let events = 0;
  runtime.subscribeEvents(() => events++);
  runtime.enter();
  const { config, preset } = fixture();
  preset.steps[0].events[0].count = 3;
  runtime.start(config, preset);
  const stale = tick;
  assert.equal(events, 1);
  runtime.exit();
  stale();
  assert.equal(events, 1);
  assert.equal(runtime.getSnapshot().connected, false);
  assert.equal(runtime.getSnapshot().running, false);
  assert.equal(
    runtime.sendOne(config, config.events[0].id)[0].key,
    "debugPanel.issue.notConnected",
  );
  runtime.enter();
  assert.equal(runtime.getSnapshot().running, false);
});
test("pause keeps connection and rejects single sends until the run ends", () => {
  const runtime = createDebugRuntime({ set: () => 1, clear: () => {} });
  let events = 0;
  runtime.subscribeEvents(() => events++);
  runtime.enter();
  const { config, preset } = fixture();
  preset.steps[0].events[0].count = 3;
  runtime.start(config, preset);
  runtime.pause();
  assert(runtime.getSnapshot().connected);
  assert.equal(
    runtime.sendOne(config, config.events[0].id)[0].key,
    "debugPanel.issue.alreadyRunning",
  );
  assert.equal(events, 1);
  runtime.exit();
});
