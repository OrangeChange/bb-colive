import test from "node:test";
import assert from "node:assert/strict";
import {
  reorderVisible,
  selectVisible,
  validateEventNames,
  audienceIssue,
} from "../src/debug/panel/interactionModel.ts";
import { createDebugViewerGroup } from "../src/debug/debugModel.ts";
test("筛选排序保留隐藏项位置，并保留对象及引用", () => {
  const items = ["a", "hidden", "b", "c"].map((id) => ({ id }));
  const next = reorderVisible(items, ["a", "b", "c"], "c", "a");
  assert.deepEqual(
    next.map((x) => x.id),
    ["c", "hidden", "a", "b"],
  );
  assert.equal(next[1], items[1]);
  assert.equal(next[0], items[3]);
});
test("观众组校验指出具体字段和对应页签", () => {
  const g = createDebugViewerGroup("观众");
  g.glory = { ...g.glory, mode: "range", min: 20, max: 10 };
  assert.deepEqual(audienceIssue(g, [g]), {
    field: "glory",
    tab: "levels",
    key: "rangeInvalid",
  });
  g.glory.mode = "fixed";
  g.guardMode = "weighted";
  g.guardWeights = [0, 0, 0, 0];
  assert.deepEqual(audienceIssue(g, [g]), {
    field: "guardWeights",
    tab: "identity",
    key: "weightsInvalid",
  });
  g.guardMode = "fixed";
  g.name = " ";
  assert.deepEqual(audienceIssue(g, [g]), {
    field: "name",
    tab: "identity",
    key: "nameRequired",
  });
});
test("全选与反选仅作用于当前结果，隐藏选择保留", () => {
  assert.deepEqual(selectVisible(["hidden", "a"], ["a", "b"], "invert"), [
    "hidden",
    "b",
  ]);
  assert.deepEqual(selectVisible(["hidden"], ["a", "b"], "all"), [
    "hidden",
    "a",
    "b",
  ]);
  assert.deepEqual(selectVisible(["hidden", "a"], ["a", "b"], "none"), [
    "hidden",
  ]);
});
test("事件配置名称定位空名称及同名项", () => {
  assert.equal(
    validateEventNames([
      { id: "a", name: " " },
      { id: "b", name: "文本" },
    ]).id,
    "a",
  );
  assert.equal(
    validateEventNames([
      { id: "a", name: "文本" },
      { id: "b", name: " 文本 " },
    ]).id,
    "b",
  );
  assert.equal(
    validateEventNames([
      { id: "a", name: "甲" },
      { id: "b", name: "乙" },
    ]),
    undefined,
  );
});
