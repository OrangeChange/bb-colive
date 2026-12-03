import test from "node:test";
import assert from "node:assert/strict";
import { debugPurchaseEffectId } from "../src/debug/debugPurchaseEffects.ts";
test("purchase effects follow normalized identity and room count", () => {
  for (const [count, id] of [
    [0, 590],
    [99, 590],
    [100, 5843],
    [665, 5843],
    [666, 5844],
    [888, 5845],
    [1000, 5849],
    [1314, 5850],
    [2233, 5851],
    [5200, 5852],
    [10000, 5853],
  ])
    assert.equal(debugPurchaseEffectId(1, count), id);
  assert.equal(debugPurchaseEffectId(2, 10000), 591);
  assert.equal(debugPurchaseEffectId(3, 0), 592);
});

import { createDebugEventConfig } from "../src/debug/debugModel.ts";
import { createDebugEventFactory } from "../src/debug/debugEventFactory.ts";
test("purchase mapping uses resolved identity and count including a new member crossing a tier", () => {
  const e = createDebugEventConfig("guard", "购买"),
    f = createDebugEventFactory(
      () => 1000000,
      () => 0,
    );
  for (const [level, count, id] of [
    [1, 99, 5843],
    [2, 99, 591],
    [3, 99, 592],
  ]) {
    const r = f.create(
      e,
      {
        ...e.data,
        guardLevel: level,
        guardCoherent: false,
        roomGuardCount: count,
        purchaseEffectIds: [5843, 591, 592],
      },
      { uid: String(level), uname: "观众", guardLevel: 0 },
      [],
    ).events[0];
    assert.equal(r.guard.effect.roomEffectId, id);
    assert.equal(r.guard.roomGuardCount, 100);
  }
});
test("new system configs have editable reasons and existing custom reasons stay unchanged", () => {
  for (const type of ["warning", "cutOff", "lock"]) {
    const e = createDebugEventConfig(type, type);
    assert.ok(e.data.reason.length > 20);
    const r = createDebugEventFactory(
      () => 1000000,
      () => 0,
    ).create(e, { ...e.data, reason: "自定义原因" }, undefined, []);
    assert.equal(r.events[0].text, "自定义原因");
  }
});
import { createDebugRuntime } from "../src/debug/debugRuntime.ts";
import { fixture } from "./debugFixtures.mjs";
test("changing the material room keeps the current run and records", () => {
  const r = createDebugRuntime({ set: () => 1, clear: () => {} }),
    { config, preset } = fixture();
  r.enter(123);
  assert.deepEqual(r.start(config, preset), []);
  const before = r.getSnapshot();
  r.setResourceRoom(456);
  assert.equal(r.getSnapshot().resourceRoomId, 456);
  assert.equal(r.getSnapshot().records, before.records);
  assert.equal(r.getSnapshot().status, before.status);
  r.exit();
  r.setResourceRoom(789);
  assert.equal(r.getSnapshot().resourceRoomId, 456);
});
test("missing matched purchase resources stop instead of producing an unanimated fallback", () => {
  const r = createDebugRuntime({ set: () => 1, clear: () => {} }),
    { config } = fixture(["guard"]);
  config.events[0].data = {
    guardLevel: 1,
    guardCoherent: false,
    roomGuardCount: 1000,
    purchaseEffectIds: [],
  };
  r.enter(123);
  r.sendOne(config, config.events[0].id);
  assert.equal(r.getSnapshot().status, "blocked");
  assert.equal(
    r.getSnapshot().issue.key,
    "debugPanel.purchaseEffectUnavailable",
  );
  assert.equal(r.getSnapshot().records.length, 0);
});
