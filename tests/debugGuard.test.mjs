import test from "node:test";
import assert from "node:assert/strict";
import {
  createDebugGenerator,
  defaultDebugRules,
} from "../src/debug/debugGenerator.ts";
test("guard purchases use normalized captain/admiral/governor levels and retain the purchased identity", () => {
  for (const [random, level, price] of [
    [0, 1, 198],
    [0.34, 2, 1998],
    [0.67, 3, 19998],
  ]) {
    const e = createDebugGenerator(() => random)({
      ...defaultDebugRules,
      viewers: 3,
      guardPercent: 100,
      types: ["guard"],
    });
    assert.equal(e.guard.level, level);
    assert.equal(e.guard.priceRmb, price);
  }
  const gen = createDebugGenerator(() => 0);
  const rules = { ...defaultDebugRules, guardPercent: 0, types: ["guard"] };
  const buy = gen(rules);
  assert.equal(buy.guard.level, 1);
  assert.equal(buy.user.guardLevel, 1);
  assert.equal(gen({ ...rules, types: ["danmu"] }).user.guardLevel, 1);
});
