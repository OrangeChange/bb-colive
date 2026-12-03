import { fixture } from "./debugFixtures.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createRoomSessions } from "../src/obs/obsRoomSessions.ts";
import { DebugConnection } from "../src/debug/debugConnection.ts";
import { debugRuntime, createDebugRuntime } from "../src/debug/debugRuntime.ts";
import { DEBUG_ROOM_ID } from "../src/debug/debugRoom.ts";

test("debug source shares the formal fanout and reconnects with OBS still subscribed", async () => {
  debugRuntime.enter();
  const pool = createRoomSessions({
    resolveRoom: async () => DEBUG_ROOM_ID,
    create: (cb) => new DebugConnection(cb),
  });
  const main = [],
    obs = [],
    states = [];
  const params = { roomIdInput: "0000", cookie: "", uid: 0 };
  const a = await pool.acquire(params, {
    onEvent: (e) => main.push(e),
    onState() {},
  });
  await a.ready;
  const b = await pool.acquire(params, {
    onEvent: (e) => obs.push(e),
    onState: (s) => states.push(s.status),
  });
  await b.ready;
  const { config } = fixture();
  debugRuntime.sendOne(config, config.events[0].id);
  assert.equal(main.length, 1);
  assert.equal(obs.length, 1);
  assert.equal(main[0].id, obs[0].id);
  assert.equal(pool.inspect()[0].subscribers, 2);
  a.release();
  debugRuntime.exit();
  assert.equal(states.at(-1), "closed");
  assert.equal(
    debugRuntime.sendOne(config, config.events[0].id)[0].key,
    "debugPanel.issue.notConnected",
  );
  debugRuntime.enter();
  const c = await pool.acquire(params, {
    onEvent: (e) => main.push(e),
    onState() {},
  });
  c.replay();
  assert.equal(states.at(-1), "connected");
  debugRuntime.sendOne(config, config.events[0].id);
  assert.equal(obs.length, 2);
  assert.equal(main.length, 2);
  debugRuntime.exit();
  b.release();
  c.release();
  assert.equal(pool.inspect().length, 0);
});
test("exit during delivery does not leave another scheduled generation task", () => {
  let timers = 0;
  const r = createDebugRuntime({ set: () => ++timers, clear: () => {} });
  r.subscribeEvents(() => r.exit());
  r.enter();
  const { config, preset } = fixture();
  r.start(config, preset);
  assert.equal(timers, 0);
  assert.equal(r.getSnapshot().running, false);
});
