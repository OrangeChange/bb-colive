import test from "node:test";
import assert from "node:assert/strict";
import { createTranslationQueue } from "../src/translation/queue.ts";
import { DEFAULT_TRANSLATION_SETTINGS as defaults } from "../src/translation/model.ts";
import { MsgType } from "../src/protocol/eventTypeCodes.ts";

const event = (id, patch = {}) => ({
  id,
  roomId: 1,
  ts: 1000,
  msgType: MsgType.Danmu,
  text: "今天能休息吗？",
  user: { uid: "1", uname: "观众" },
  ...patch,
});
function fixture(translate) {
  let time = 1000;
  let calls = 0;
  let conversation;
  const results = new Map();
  const settings = {
    ...defaults,
    provider: "gemini",
    model: "gemini-3.6-flash",
    source: "zh-CN",
    target: "ja",
    enabled: true,
  };
  const queue = createTranslationQueue({
    settings: () => settings,
    cached: (key) => results.get(key),
    save: (value) => results.set(value.key, value),
    status: () => {},
    now: () => time,
    conversation: () => conversation,
    translate: async (...args) => {
      calls++;
      return translate ? translate(...args) : "今日は休めますか？";
    },
  });
  return {
    queue,
    settings,
    results,
    get calls() {
      return calls;
    },
    tick: (delta) => (time += delta),
    context: (value) => (conversation = value),
  };
}
test("跨事件复用60秒成功译文，每条事件仍有独立结果", async () => {
  const f = fixture();
  const a = await f.queue.request(event("a"), "ja");
  const b = await f.queue.request(event("b"), "ja");
  assert.equal(f.calls, 1);
  assert.notEqual(a.key, b.key);
  assert.equal(b.text, a.text);
  f.tick(60000);
  await f.queue.request(event("c"), "ja");
  assert.equal(f.calls, 2);
});
test("跨事件并发只请求一次，重译绕过两层复用", async () => {
  let finish;
  const f = fixture(() => new Promise((resolve) => (finish = resolve)));
  const first = f.queue.request(event("a"), "ja");
  const second = f.queue.request(event("b"), "ja");
  assert.equal(f.calls, 1);
  finish("今日は休めますか？");
  await Promise.all([first, second]);
  const refresh = f.queue.request(event("a"), "ja", true, true);
  assert.equal(f.calls, 2);
  finish("今日は休めますか？");
  assert.ok(await refresh);
});
test("配置、房间、保护内容、上下文和字段用途不同不会复用", async () => {
  const f = fixture();
  await f.queue.request(event("a"), "ja");
  for (const [index, patch] of [
    { roomId: 2 },
    { emotes: { 今天: "image" } },
    { user: { uid: "2", uname: "今天" } },
    { translationContext: "system-reason" },
  ].entries())
    await f.queue.request(event(String(index), patch), "ja");
  assert.equal(f.calls, 5);
  f.context({
    speaker: "speaker1",
    references: [
      {
        eventId: "ref",
        eventKey: "ref",
        speaker: "speaker2",
        text: "今天安排不一样",
        hint: "recent",
        repetitions: 1,
        seconds_before: 1,
      },
    ],
  });
  await f.queue.request(event("context"), "ja");
  assert.equal(f.calls, 6);
  f.settings.glossary = "休息 = 休む";
  await f.queue.request(event("glossary"), "ja");
  assert.equal(f.calls, 7);
  f.settings.model = "gemini-3.5-flash-lite";
  await f.queue.request(event("model"), "ja");
  assert.equal(f.calls, 8);
});
test("失败不缓存，重置后旧请求不能填回新会话", async () => {
  let fail = true;
  const f = fixture(() => {
    if (fail) throw Error("network");
    return "今日は休めますか？";
  });
  await f.queue.request(event("a"), "ja");
  fail = false;
  assert.ok(await f.queue.request(event("b"), "ja"));
  assert.equal(f.calls, 2);
  f.queue.reset();
  await f.queue.request(event("c"), "ja");
  assert.equal(f.calls, 3);
});

test("断开后同一事件重新请求不等待旧会话，也不复用迟到结果", async () => {
  const pending = [];
  const f = fixture(() => new Promise((resolve) => pending.push(resolve)));
  const old = f.queue.request(event("same"), "ja");
  f.queue.reset();
  const current = f.queue.request(event("same"), "ja");
  assert.equal(f.calls, 2);
  pending[0]("明日は休めますか？");
  assert.equal(await old, undefined);
  const duplicate = f.queue.request(event("other"), "ja");
  pending[1]("今日は休めますか？");
  assert.equal((await current).text, "今日は休めますか？");
  assert.equal((await duplicate).text, "今日は休めますか？");
  assert.equal(f.calls, 2);
});
