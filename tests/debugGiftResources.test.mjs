import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultDebugGift,
  poolDebugGifts,
  matchDebugPoolGifts,
} from "../src/debug/debugGiftResources.ts";
const pool = {
  id: 10,
  name: "箱",
  price: 10,
  gifts: [
    {
      id: 2,
      name: "花",
      price: 1,
      image: "https://example.com/flower.png",
      chance: "80%",
      ratio: 0.1,
    },
    {
      id: 3,
      name: "星",
      price: 46,
      image: "https://example.com/star.png",
      chance: "20%",
      ratio: 4.6,
    },
  ],
};
test("default paid gift is the exact catalog fan club light", () => {
  assert.equal(
    defaultDebugGift([{ id: 1, name: "辣条", price: 100, coin_type: "gold" }]),
    undefined,
  );
  const g = defaultDebugGift([
    {
      id: 7,
      name: "粉丝团灯牌",
      price: 1000,
      coin_type: "gold",
      img_basic: "lamp.png",
    },
  ]);
  assert.equal(g.giftId, 7);
  assert.equal(g.price, 1);
  assert.equal(g.icon, "lamp.png");
});
test("box results contain only its official pool with parsed probabilities", () => {
  const gifts = poolDebugGifts(pool);
  assert.deepEqual(
    gifts.map((g) => g.giftId),
    [2, 3],
  );
  assert.deepEqual(
    gifts.map((g) => g.weight),
    [80, 20],
  );
  assert.equal(
    matchDebugPoolGifts([{ ...gifts[0], giftId: 1, name: "辣条" }], pool),
    undefined,
  );
  const changed = matchDebugPoolGifts(
    [{ ...gifts[0], price: 999, weight: 12 }],
    pool,
  );
  assert.equal(changed[0].price, 1);
  assert.equal(changed[0].weight, 12);
  assert.equal(
    poolDebugGifts({ ...pool, gifts: [{ ...pool.gifts[0], chance: "—" }] }),
    undefined,
  );
});
import { prepareDebugGiftResources } from "../src/debug/debugGiftPreparation.ts";
test("sending rejects old out-of-pool results and does not mutate saved configs", async () => {
  const config = {
    events: [
      {
        id: "e",
        type: "blindGift",
        data: { blindId: 10, gifts: [{ giftId: 1, name: "辣条", price: 0.1 }] },
      },
    ],
  };
  const before = structuredClone(config);
  const resources = { pool: async () => pool, catalog: async () => [] };
  assert.equal(
    (await prepareDebugGiftResources(config, ["e"], resources)).issues[0].key,
    "debugPanel.poolMismatch",
  );
  assert.deepEqual(config, before);
  config.events[0].data.gifts = poolDebugGifts(pool);
  const prepared = await prepareDebugGiftResources(config, ["e"], resources);
  assert.deepEqual(prepared.issues, []);
  assert.equal(prepared.config.events[0].data.blindPrice, 10);
  const failed = await prepareDebugGiftResources(config, ["e"], {
    ...resources,
    pool: async () => {
      throw Error("offline");
    },
  });
  assert.equal(failed.issues[0].key, "debugPanel.poolFailed");
});
