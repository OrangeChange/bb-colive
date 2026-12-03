import { fixture } from "./debugFixtures.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  createDebugGenerator,
  defaultDebugRules,
} from "../src/debug/debugGenerator.ts";
import { createDebugRuntime } from "../src/debug/debugRuntime.ts";
test("gift combos retain the same viewer and each event carries its own paid amount", () => {
  let r = 0;
  const gen = createDebugGenerator(
    () => (r++ % 8) / 8,
    () => 100,
  );
  const rules = {
    ...defaultDebugRules,
    types: ["gift"],
    combo: 3,
    gift: { id: 1, name: "测试礼物", price: 2000, count: 2 },
  };
  const es = Array.from({ length: 4 }, () => gen(rules));
  assert.equal(new Set(es.slice(0, 3).map((e) => e.user.uid)).size, 1);
  assert.equal(new Set(es.slice(0, 3).map((e) => e.comboId)).size, 1);
  assert.notEqual(es[2].comboId, es[3].comboId);
  assert.equal(
    es.reduce((n, e) => n + e.gift.paymentRmb, 0),
    16,
  );
});
test("finite generation stops at the configured count without leaving a timer", () => {
  let scheduled;
  const r = createDebugRuntime({
    set: (fn) => ((scheduled = fn), 1),
    clear: () => {
      scheduled = undefined;
    },
  });
  const { config, preset } = fixture();
  preset.steps[0].events[0].count = 2;
  r.enter();
  r.start(config, preset);
  assert.equal(r.getSnapshot().sent, 1);
  const tick = scheduled;
  scheduled = undefined;
  tick();
  assert.equal(r.getSnapshot().sent, 2);
  assert.equal(r.getSnapshot().running, false);
  assert.equal(scheduled, undefined);
  r.exit();
});
test("separate sessions cannot reuse an event identity at the same clock time", () => {
  assert.notEqual(
    createDebugGenerator(
      () => 0,
      () => 100,
    )(defaultDebugRules).id,
    createDebugGenerator(
      () => 0,
      () => 100,
    )(defaultDebugRules).id,
  );
});
