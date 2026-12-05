import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TRANSLATION_SETTINGS,
  automaticTranslationEnabled,
} from "../src/translation/model.ts";
import { createTranslationQueue } from "../src/translation/queue.ts";
import {
  eventCopy,
  fieldEvent,
  projectEventFields,
} from "../src/translation/eventFields.ts";
import { translationKey } from "../src/translation/model.ts";
import { translationRunState } from "../src/translation/status.ts";
import { eventTerminology } from "../src/translation/eventTerminology.ts";

test("韩语动态条件与本地身份使用同一套术语", () => {
  const terms = eventTerminology(
    "总督可参与，粉丝牌至少5级",
    "ko",
    "participation",
  );
  assert.equal(terms["总督"], "총독");
  assert.equal(terms["粉丝牌"], "팬 메달");
  assert.deepEqual(eventTerminology("粉丝牌星光", "ko", "gift-name"), {});
});

const event = { id: "event", roomId: 1, ts: 1, msgType: 0, text: "Hello" };
test("翻译恢复成功后，相同错误再次出现时重新报告", async () => {
  const settings = { ...DEFAULT_TRANSLATION_SETTINGS, source: "en", target: "ja" };
  const errors = [];
  let calls = 0;
  const queue = createTranslationQueue({
    settings: () => settings,
    cached: () => undefined,
    save: () => {},
    status: (_pending, error) => { if (error) errors.push(error); },
    translate: async () => { if (++calls !== 2) throw Error("network"); return "こんにちは"; },
  });
  for (let i = 0; i < 3; i++) await queue.request({ ...event, id: String(i), text: `Hello ${i}` }, "ja", true);
  assert.deepEqual(errors, ["network", "network"]);
});
test("切换目标语言后不保存旧请求的迟到结果", async () => {
  let settings = { ...DEFAULT_TRANSLATION_SETTINGS, source: "en", target: "ja" };
  let finish;
  const saved = [];
  const queue = createTranslationQueue({ settings: () => settings, cached: () => undefined, save: result => saved.push(result), status: () => {}, translate: () => new Promise(resolve => { finish = resolve; }) });
  const pending = queue.request(event, "ja", true);
  settings = { ...settings, target: "ko" };
  finish("こんにちは");
  assert.equal(await pending, undefined);
  assert.equal(saved.length, 0);
});
test("重新翻译绕过当前事件缓存，失败保留旧译文", async () => {
  const settings = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    source: "en",
    target: "ja",
  };
  const results = {};
  let calls = 0;
  const q = createTranslationQueue({
    settings: () => settings,
    cached: (key) => results[key],
    save: (r) => (results[r.key] = r),
    status: () => {},
    translate: async () => {
      calls++;
      if (calls === 3) throw Error("network");
      return "译文" + calls;
    },
  });
  assert.equal((await q.request(event, "ja", true)).text, "译文1");
  assert.equal((await q.request(event, "ja", true)).text, "译文1");
  assert.equal((await q.request(event, "ja", true, true)).text, "译文2");
  await q.request(event, "ja", true, true);
  assert.equal((await q.request(event, "ja", true)).text, "译文2");
  assert.equal(calls, 3);
});
test("自动范围默认全开，过滤不影响已有单条译文", () => {
  const settings = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    enabled: true,
    target: "en",
    autoEvents: { paid: false },
  };
  const gift = { ...event, msgType: 1, gift: { name: "星光", count: 1 } };
  assert.equal(automaticTranslationEnabled(settings, gift), false);
  assert.equal(automaticTranslationEnabled(settings, event), true);
  assert.equal(
    automaticTranslationEnabled(
      settings,
      fieldEvent(gift, { path: "gift.name", text: "星光", shared: true }),
    ),
    false,
  );
  const state = { settings, results: {} };
  assert.equal(eventCopy("送出", state, "main", gift), "送出");
  assert.equal(projectEventFields(gift, state, "main"), gift);
});
test("共享名称重新翻译只覆盖选中事件", () => {
  const settings = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    enabled: true,
    target: "en",
    outputs: { main: { mode: "translated" } },
  };
  const a = { ...event, msgType: 1, gift: { name: "星光", count: 1 } },
    b = { ...a, id: "another" };
  const shared = fieldEvent(a, {
    path: "gift.name",
    text: "星光",
    shared: true,
  });
  const local = fieldEvent(a, {
    path: "gift.name",
    text: "星光",
    shared: false,
  });
  const state = {
    settings,
    results: {
      [translationKey(shared, "en", settings)]: { text: "Starlight", source: "星光", target: "en" },
      [translationKey(local, "en", settings)]: { text: "Star glow", source: "星光", target: "en" },
    },
  };
  assert.equal(projectEventFields(a, state, "main").gift.name, "Star glow");
  assert.equal(projectEventFields(b, state, "main").gift.name, "Starlight");
});
test("运行状态区分关闭、处理中、限流及配置异常", () => {
  const s = { ...DEFAULT_TRANSLATION_SETTINGS, enabled: true };
  assert.equal(
    translationRunState({ ...s, enabled: false }, 0, "", 0, 100),
    "manual",
  );
  assert.equal(translationRunState(s, 0, "", 0, 100), "ready");
  assert.equal(translationRunState(s, 2, "", 0, 100), "working");
  assert.equal(translationRunState(s, 0, "quota", 1000, 100), "limited");
  assert.equal(
    translationRunState({ ...s, enabled: false }, 0, "quota", 1000, 100),
    "manual",
  );
  assert.equal(translationRunState(s, 0, "quota", 1000, 1001), "ready");
  assert.equal(
    translationRunState({ ...s, provider: "openai", options: {apiSource:"custom"} }, 0, "", 0, 100),
    "setup",
  );
  assert.equal(translationRunState(s, 0, "credentials", 0, 100), "setup");
});
test("限流时间随状态发送，过滤范围变化取消尚未发出的自动请求", async () => {
  let settings = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    enabled: true,
    source: "en",
    target: "ja",
  };
  let now = 100;
  const statuses = [];
  let calls = 0;
  let finish;
  const q = createTranslationQueue({
    settings: () => settings,
    now: () => now,
    cached: () => undefined,
    save: () => {},
    status: (...args) => statuses.push(args),
    translate: async () => {
      calls++;
      if (calls === 1) throw Error("quota");
      return "ok";
    },
  });
  await q.request(event, "ja");
  assert.ok(statuses.some((s) => s[2] === 60100));
  await q.request({ ...event, id: "limited" }, "ja");
  assert.equal(calls, 1);
  now = 60101;
  await q.request({ ...event, id: "resume" }, "ja");
  assert.equal(calls, 2);
  let starts = 0;
  const pending = [];
  const p = createTranslationQueue({
    settings: () => settings,
    cached: () => undefined,
    save: () => {},
    status: () => {},
    translate: () => {
      starts++;
      return new Promise((resolve) => pending.push(resolve));
    },
  });
  const jobs = [1, 2, 3].map((id) =>
    p.request({ ...event, id: String(id), text: `Hello ${id}` }, "ja"),
  );
  settings = { ...settings, autoEvents: { chat: false } };
  pending.forEach((resolve) => resolve("ok"));
  await Promise.all(jobs);
  assert.equal(starts, 2);
});

test("模型不可用时提示修改配置", () => {
  assert.equal(translationRunState({ ...DEFAULT_TRANSLATION_SETTINGS, provider: "gemini", model: "invalid" }, 0, "modelUnavailable"), "setup");
});
