import test from "node:test";
import assert from "node:assert/strict";
import { createObsOutputState } from "../src/obs/obsOutputState.ts";
import { MsgType } from "../src/protocol/types.ts";
import { DEFAULT_EVENT_WINDOW_PREFERENCES as defaults } from "../src/windows/eventWindowPreferences.ts";
import * as channels from "../src/windows/eventWindowChannels.ts";
import { componentRuntime } from "./helpers/componentRuntime.mjs";

const settings = {
  ...defaults, capacity: 1, mergeSameDanmu: false, showGiftEffect: true,
  display: { ...defaults.display, eventAnimationPreset: "fade", eventAnimationDurationMs: 200 },
};
const chat = (id, dedupe = id) => ({
  id, dedupe, roomId: 1, ts: 1000, msgType: MsgType.Danmu, text: id,
  user: { uid: "1", uname: "u" },
});

test("OBS 淘汰早期消息后仍识别近期重复和迟到的独立连击", () => {
  const effects = [];
  const state = createObsOutputState(1, settings, {}, event => effects.push(event.id));
  const gift = {
    ...chat("gift"), msgType: MsgType.Gift, comboId: "combo",
    gift: { id: 1, count: 1, totalRmb: 10, paymentRmb: 10, coinType: "gold" },
  };
  state.accept(gift, 1000);
  for (let i = 0; i < 20001; i++) {
    state.accept(chat(String(i)), 1001 + i);
    if (i % 20 === 0) state.snapshot(1001 + i);
  }
  assert.equal(state.accept(chat("1"), 22000), false);
  assert.equal(state.accept(chat("20000"), 22000), false);
  assert.equal(state.accept({...gift, isComboUpdate: true, ts: 22000}, 22000), false);
  state.accept(chat("0"), 22001);
  assert.equal(state.snapshot(22001).events[0].id, "0");
  state.accept({...gift, id: "late", dedupe: "late", ts: 22002}, 22002);
  assert.deepEqual(effects, ["gift"]);
  state.clear();
  state.accept(gift, 22003);
  assert.deepEqual(effects, ["gift", "gift"]);
});

test("OBS 同协议 ID 在退场期间独立显示，退场结束后释放渲染标识", () => {
  const state = createObsOutputState(1, settings);
  state.accept(chat("a"), 1000);
  state.accept(chat("b"), 1001);
  assert.deepEqual(state.snapshot(1001).animatedRemovalKeys, ["a"]);
  state.accept(chat("a", "second"), 1010);
  assert.notEqual(state.snapshot(1010).events[0].reactKey ?? "a", "a");
  state.snapshot(1201);
  state.accept(chat("a", "third"), 1202);
  assert.equal(state.snapshot(1202).events[0].reactKey ?? "a", "a");
});

test("浮窗特效保留在屏、退场和先到的通知，老行离场后释放手动重播资源", () => {
  const app = componentRuntime("src/windows/FloatingEventWindow.tsx", { "./eventWindowChannels": channels }, ["pruneGiftEffectResources"]);
  const prune = app.exports.pruneGiftEffectResources;
  const resources = new Map();
  const rows = [{id:"0"}, {id:"0",reactKey:"1"}];
  for (let i = 0; i < 1000; i++) {
    resources.set(String(i), {id:i});
    prune(resources,rows);
  }
  assert.equal(resources.size, 66);
  assert.equal(resources.get("0").id, 0);
  assert.equal(resources.get("1").id, 1);
  assert.equal(resources.get("999").id, 999);
  prune(resources,[]);
  assert.equal(resources.size, 64);
  assert.equal(resources.has("0"), false);
  assert.equal(resources.has("1"), false);
  app.close();
});
