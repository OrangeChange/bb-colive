import test from "node:test";
import assert from "node:assert/strict";
import {
  debugGiftQuantities,
  replaceDebugEventReferences,
  replaceDebugStepViewerGroup,
  debugVisibleRecordData,
} from "../src/debug/panel/panelModel.ts";
test("内容集记录不显示未使用的默认正文和功能口令", () => {
  const data = {
    contentMode: "sets",
    text: "default",
    command: "报名",
    contentSets: [
      {
        id: "s",
        name: "set",
        weight: 100,
        order: "random",
        messages: ["actual"],
      },
    ],
    combo: false,
    comboCount: 3,
  };
  const view = debugVisibleRecordData(data, "chat");
  assert.equal(view.contentMode, "sets");
  assert.equal(view.text, undefined);
  assert.equal(view.command, undefined);
  assert.equal(view.comboCount, undefined);
  assert.equal(data.contentSets[0].messages[0], "actual");
  assert.equal(
    debugVisibleRecordData({ ...data, contentMode: "command" }, "chat").command,
    "报名",
  );
  assert.equal(
    debugVisibleRecordData({ ...data, contentMode: "fixed" }, "chat").text,
    "default",
  );
  assert.equal(
    debugVisibleRecordData({ text: "warning" }, "warning").text,
    "warning",
  );
});
test("删除组时同时修复步骤筛选与逐项覆盖且不改其他内容", () => {
  const step = {
    ...createDebugStep("s"),
    viewerGroupId: "removed",
    events: [
      {
        id: "a",
        eventId: "event",
        count: 2,
        weight: 100,
        overrides: {
          replyGroupId: "removed",
          targetGroupId: "removed",
          text: "kept",
        },
      },
    ],
  };
  const next = replaceDebugStepViewerGroup(step, "removed", "all");
  assert.equal(next.viewerGroupId, "all");
  assert.deepEqual(next.events[0].overrides, {
    replyGroupId: "all",
    targetGroupId: "all",
    text: "kept",
  });
  assert.equal(step.events[0].overrides.replyGroupId, "removed");
});
import {
  createDebugEventConfig,
  createDebugStep,
} from "../src/debug/debugModel.ts";

test("同类型替换只改引用并保留每条独立来源和字段覆盖", () => {
  const old = createDebugEventConfig("chat", "old"),
    replacement = createDebugEventConfig("chat", "new");
  const step = {
    ...createDebugStep("step"),
    events: [
      {
        id: "row",
        eventId: old.id,
        count: 8,
        weight: 20,
        overrides: { text: "local" },
        sourceStepId: "source",
        participantStepId: "participants",
      },
    ],
  };
  const preset = {
    id: "preset",
    name: "preset",
    steps: [step],
    repeats: 2,
    requirements: [{ eventId: old.id, name: old.name, type: old.type }],
  };
  const next = replaceDebugEventReferences(preset, [old], replacement);
  assert.deepEqual(next.steps[0].events[0], {
    ...step.events[0],
    eventId: replacement.id,
  });
  assert.equal(preset.steps[0].events[0].eventId, old.id);
  assert.equal(next.requirements[0].eventId, replacement.id);
});
test("不同类型替换清除不兼容覆盖与来源并保留数量和未受影响的行", () => {
  const old = createDebugEventConfig("chat", "old"),
    replacement = createDebugEventConfig("gift", "new");
  const untouched = {
    id: "keep",
    eventId: "keep",
    count: 2,
    weight: 5,
    overrides: { text: "keep" },
  };
  const step = {
    ...createDebugStep("step"),
    events: [
      {
        id: "row",
        eventId: old.id,
        count: 8,
        weight: 20,
        overrides: { text: "local" },
        sourceStepId: "source",
        participantStepId: "participants",
      },
      untouched,
    ],
  };
  const next = replaceDebugEventReferences(
    { id: "p", name: "p", steps: [step], repeats: 1, requirements: [] },
    [old],
    replacement,
  );
  assert.equal(next.steps[0].events[0].overrides, undefined);
  assert.equal(next.steps[0].events[0].sourceStepId, undefined);
  assert.equal(next.steps[0].events[0].participantStepId, undefined);
  assert.equal(next.steps[0].events[0].count, 8);
  assert.deepEqual(next.steps[0].events[1], untouched);
});
test("礼物摘要使用每项数量范围、连送次数及本步骤赠送性质", () => {
  const gift = {
    ...createDebugEventConfig("gift", "gift"),
    data: {
      gifts: [
        {
          id: "g",
          giftId: 1,
          name: "g",
          price: 1,
          min: 2,
          max: 4,
          weight: 100,
        },
      ],
      combo: true,
      comboCount: 3,
    },
  };
  assert.deepEqual(debugGiftQuantities(gift, 5), {
    boxes: 0,
    min: 30,
    max: 60,
    combo: 3,
  });
  assert.deepEqual(
    debugGiftQuantities(
      { ...gift, data: { ...gift.data, giftNature: "blind", boxes: 2 } },
      5,
    ),
    { boxes: 30, min: 30, max: 30, combo: 3 },
  );
});
