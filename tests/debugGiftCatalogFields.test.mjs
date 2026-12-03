import test from "node:test";
import assert from "node:assert/strict";
import { repairDebugPlatformGifts } from "../src/debug/debugGiftResources.ts";
import { prepareDebugGiftResources } from "../src/debug/debugGiftPreparation.ts";
const saved = {
  id: "old-custom",
  giftId: 42,
  name: "自定义名称",
  price: 999,
  min: 2,
  max: 4,
  weight: 35,
  custom: true,
};
const catalog = [
  {
    id: 42,
    name: "平台礼物",
    price: 2500,
    coin_type: "gold",
    img_basic: "gift.png",
  },
];
test("legacy custom gifts with real IDs use catalog identity and preserve quantity rules", () => {
  const normalized = repairDebugPlatformGifts([saved], catalog, "normal");
  assert.equal(normalized[0].name, "平台礼物");
  assert.equal(normalized[0].price, 2.5);
  assert.equal(normalized[0].custom, false);
  assert.equal(normalized[0].min, 2);
  assert.equal(normalized[0].max, 4);
  assert.equal(normalized[0].weight, 35);
  assert.equal(saved.name, "自定义名称");
});
test("legacy custom gifts outside catalog report a mismatch without overwriting configuration", async () => {
  const config = {
    events: [
      { id: "e", type: "gift", data: { gifts: [{ ...saved, giftId: 0 }] } },
    ],
  };
  const before = structuredClone(config);
  const result = await prepareDebugGiftResources(config, ["e"], {
    catalog: async () => catalog,
    pool: async () => {
      throw Error("unused");
    },
  });
  assert.equal(result.issues[0]?.key, "debugPanel.giftMismatch");
  assert.deepEqual(result.config, before);
  assert.deepEqual(config, before);
});
