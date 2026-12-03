import test from "node:test";
import assert from "node:assert/strict";
import { debugPresetHasSavedReferences } from "../src/debug/panel/presetSave.ts";

const config = {
  groups: [{ id: "saved-group" }],
  events: [{ id: "saved-event", data: { text: "saved" } }],
};
const preset = {
  steps: [
    {
      events: [{ eventId: "saved-event" }],
      overrideViewers: false,
      viewerGroupId: "all",
    },
  ],
};

test("预设只引用已保存事件，配置正文草稿不影响独立保存", () => {
  assert.equal(debugPresetHasSavedReferences(config, preset), true);
  assert.equal(config.events[0].data.text, "saved");
});
test("新配置、新事件和新观众组必须先保存配置", () => {
  assert.equal(debugPresetHasSavedReferences(undefined, preset), false);
  assert.equal(
    debugPresetHasSavedReferences(config, {
      steps: [{ ...preset.steps[0], events: [{ eventId: "new-event" }] }],
    }),
    false,
  );
  assert.equal(
    debugPresetHasSavedReferences(config, {
      steps: [
        {
          ...preset.steps[0],
          overrideViewers: true,
          viewerGroupId: "new-group",
        },
      ],
    }),
    false,
  );
  assert.equal(
    debugPresetHasSavedReferences(config, {
      steps: [
        {
          ...preset.steps[0],
          overrideViewers: true,
          viewerGroupId: "saved-group",
        },
      ],
    }),
    true,
  );
});
