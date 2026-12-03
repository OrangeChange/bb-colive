import test from "node:test";
import assert from "node:assert/strict";
import {
  createDebugGenerator,
  defaultDebugRules,
} from "../src/debug/debugGenerator.ts";
test("entry events carry the normalized action text for all output renderers", () => {
  const e = createDebugGenerator(() => 0)({
    ...defaultDebugRules,
    types: ["entry"],
  });
  assert.equal(e.msgType, 10);
  assert.equal(e.interactKind, "entry");
  assert.equal(e.text, "进入直播间");
});
