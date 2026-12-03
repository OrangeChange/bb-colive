import test from "node:test";
import assert from "node:assert/strict";
import { resolveDebugValues } from "../src/debug/debugValueRules.ts";
import { createDebugEventFactory } from "../src/debug/debugEventFactory.ts";
import { createDebugEventConfig } from "../src/debug/debugModel.ts";
test("SC mixes fixed prices and ranges sequentially in the formal factory", () => {
  const e = createDebugEventConfig("sc", "SC"),
    c = new Map();
  const d = {
    scAmountOrder: "sequential",
    scAmounts: [
      { id: "a", kind: "fixed", min: 30, max: 30, weight: 100 },
      { id: "b", kind: "range", min: 50, max: 100, weight: 100 },
      { id: "c", kind: "range", min: 500, max: 1000, weight: 100 },
    ],
  };
  assert.deepEqual(
    [0, 1, 2, 3].map(() => resolveDebugValues(d, "e", c, () => 0.5).scPrice),
    [30, 75, 750, 30],
  );
  const f = createDebugEventFactory(
    () => 1000,
    () => 0.5,
  );
  assert.equal(f.create(e, d, undefined, []).events[0].sc.price, 30);
});
test("manual purchase tier follows the generated identity", () => {
  for (const [level, id] of [
    [1, 5850],
    [2, 591],
    [3, 592],
  ]) {
    const e = createDebugEventConfig("guard", "购买");
    const r = createDebugEventFactory(
      () => 1000,
      () => 0,
    ).create(
      e,
      {
        ...e.data,
        guardLevel: level,
        guardCoherent: false,
        guardEffectMode: "manual",
        guardEffectTier: 1314,
        purchaseEffectIds: [5850, 591, 592],
      },
      { uid: "a", uname: "a", guardLevel: 0 },
      [],
    );
    assert.equal(r.events[0].guard.effect.roomEffectId, id);
  }
});

import { completeDebugEventData } from "../src/debug/debugEventDefaults.ts";
import { validateDebugEvent } from "../src/debug/debugRunValidation.ts";
import { debugScAmountOptions } from "../src/debug/debugValueRules.ts";
import { createDebugRuntime } from "../src/debug/debugRuntime.ts";
import { createDebugControlHandler } from "../src/debug/debugControlProtocol.ts";
test("defaults fill reason boxes and preserve custom causes, candidates and real media", () => {
  for (const type of ["warning", "cutOff", "lock"]) {
    assert.ok(completeDebugEventData(type, {}).reason.length > 20);
    assert.equal(
      completeDebugEventData(type, { text: "自定义原因" }).reason,
      "自定义原因",
    );
    const candidate = {
      rules: {
        reason: {
          mode: "candidates",
          values: [{ value: "原因甲", weight: 100 }],
        },
      },
    };
    assert.equal(completeDebugEventData(type, candidate), candidate);
  }
  assert.equal(
    completeDebugEventData("mixedText", { mixedText: "你好 [表情]", media: [] })
      .mixedText,
    "",
  );
  const real = { mixedText: "你好 [表情]", media: [{ url: "actual.png" }] };
  assert.equal(completeDebugEventData("mixedText", real), real);
});
test("old SC price ranges and candidates keep their values and weights", () => {
  assert.deepEqual(
    debugScAmountOptions({
      rules: { scPrice: { mode: "range", min: 50, max: 100 } },
    })[0],
    { id: "legacy-sc-0", kind: "range", min: 50, max: 100, weight: 100 },
  );
  assert.deepEqual(
    debugScAmountOptions({
      rules: {
        scPrice: {
          mode: "candidates",
          values: [
            { value: 30, weight: 70 },
            { value: 100, weight: 30 },
          ],
        },
      },
    }).map((x) => [x.min, x.weight]),
    [
      [30, 70],
      [100, 30],
    ],
  );
});
test("invalid amount ranges are blocked and stale old price rules do not override new rules", () => {
  const e = createDebugEventConfig("sc", "SC");
  e.data = {
    scAmounts: [{ id: "a", kind: "range", min: 100, max: 50, weight: 100 }],
  };
  assert.equal(validateDebugEvent(e)[0].key, "debugPanel.invalidScAmounts");
  e.data.scAmounts[0].max = 200;
  e.data.rules = { scPrice: { mode: "range", min: 99, max: 1 } };
  assert.deepEqual(validateDebugEvent(e), []);
  assert.equal(
    resolveDebugValues(e.data, "a", new Map(), () => 0).scPrice,
    100,
  );
});
test("room selection command preserves configuration and rejects active or paused tests", () => {
  const r = createDebugRuntime({ set: () => 1, clear: () => {} });
  r.enter(1);
  const h = createDebugControlHandler(r);
  assert.deepEqual(h({ type: "resource-room", roomId: 645306 }), []);
  assert.equal(r.getSnapshot().resourceRoomId, 645306);
  const state = { ...r.getSnapshot(), running: true };
  const blocked = createDebugControlHandler({ ...r, getSnapshot: () => state });
  assert.equal(
    blocked({ type: "resource-room", roomId: 2 })[0].key,
    "debugPanel.finishRunBeforeRoomChange",
  );
  assert.equal(r.getSnapshot().resourceRoomId, 645306);
});

test('manual effect tiers do not replace the actual room count',()=>{const e=createDebugEventConfig('guard','购买');const r=createDebugEventFactory(()=>1000,()=>0).create(e,{...e.data,guardLevel:1,guardCoherent:false,roomGuardCount:10,guardEffectMode:'manual',guardEffectTier:1314,purchaseEffectIds:[5850]},{uid:'a',uname:'a',guardLevel:0},[]);assert.equal(r.events[0].guard.roomGuardCount,11);assert.equal(r.events[0].guard.effect.roomEffectId,5850)});

import {fixture} from './debugFixtures.mjs';
test('manual purchase runs retain room-count updates between events',()=>{const {config}=fixture(['guard']);config.events[0].data={guardLevel:1,guardCoherent:false,previousGuardLevel:0,roomGuardCount:10,guardEffectMode:'manual',guardEffectTier:1314,purchaseEffectIds:[5850]};const r=createDebugRuntime({set:()=>1,clear:()=>{}});r.enter(1);r.sendOne(config,config.events[0].id);r.sendOne(config,config.events[0].id);assert.deepEqual(r.getSnapshot().records.map(x=>x.events[0].guard.roomGuardCount),[11,12])});
import {parseDebugResourceRoom} from '../src/debug/debugRoom.ts';
test('material rooms accept room numbers and canonical links, excluding the debug room',()=>{assert.equal(parseDebugResourceRoom('645306'),'645306');assert.equal(parseDebugResourceRoom('https://live.bilibili.com/645306?from=search'),'645306');assert.equal(parseDebugResourceRoom('https://live.bilibili.com/h5/645306'),'645306');assert.equal(parseDebugResourceRoom('0000'),undefined);assert.equal(parseDebugResourceRoom('https://live.bilibili.com/0000'),undefined)});
