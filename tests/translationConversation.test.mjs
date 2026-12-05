import test from "node:test";
import assert from "node:assert/strict";
import { createRecentConversation } from "../src/translation/conversation.ts";
import { protectTranslationTokens } from "../src/translation/model.ts";
import { validTranslationResult } from "../src/translation/resultValidation.ts";
import { MsgType } from "../src/protocol/eventTypeCodes.ts";
const message = (id, text, ts = 1000, uid = "1", roomId = 1) => ({
  id,
  text,
  ts,
  roomId,
  msgType: MsgType.Danmu,
  user: { uid, uname: `观众${uid}` },
});
test("关联句优先，近期候选去重，不跨房间或引用未来", () => {
  const context = createRecentConversation(() => 5000);
  context.record(message("anchor", "鱿鱼用两根签子撑着", 1000, "2"));
  context.record(message("other", "显卡价格三千元", 1500, "3", 2));
  for (let i = 0; i < 120; i++)
    context.record(message("laugh" + i, "哈哈哈", 2000 + i, "3"));
  context.record(message("future", "现在已经换话题了", 6000, "2"));
  const current = message("current", "不用俩签子，会断掉", 5000, "1");
  const selected = context.select(current);
  assert(selected.references.some((r) => r.text === "鱿鱼用两根签子撑着"));
  assert(
    !selected.references.some(
      (r) => r.text.includes("显卡") || r.text.includes("换话题"),
    ),
  );
  assert.equal(
    selected.references.filter((r) => r.text === "哈哈哈").length,
    1,
  );
  assert(selected.references.length <= 8);
});
test("回复对象与同一观众只是候选；快照固定、撤回移除、断开清空", () => {
  const context = createRecentConversation(() => 6000);
  context.record(message("reply", "这是对方刚才说的话", 1000, "2"));
  context.record(message("self", "我刚才说的是另一个东西", 2000, "1"));
  const current = {
    ...message("now", "这个呢", 3000, "1"),
    replyTo: { uid: "2", uname: "观众2" },
  };
  const snapshot = context.select(current);
  assert(snapshot.references.some((r) => r.hint === "reply_candidate"));
  assert(snapshot.references.some((r) => r.hint === "same_speaker"));
  context.record(message("next", "新话题", 4000, "4"));
  assert(!snapshot.references.some((r) => r.text === "新话题"));
  context.removeIds(1, ["reply"]);
  assert(
    !context.select(current).references.some((r) => r.text.includes("对方")),
  );
  context.clear();
  assert.equal(context.select(current), undefined);
});
test("过期记录、礼物和系统信息不成为聊天上下文", () => {
  let now = 1000;
  const context = createRecentConversation(() => now);
  context.record(message("old", "很久以前的话"));
  context.record({ ...message("gift", "礼物通知"), msgType: MsgType.Gift });
  context.record({
    ...message("sc", ""),
    msgType: MsgType.SuperChat,
    sc: { message: "这是留言正文" },
  });
  assert(
    context
      .select(message("now", "看看", 2000))
      .references.some((r) => r.text === "这是留言正文"),
  );
  assert(
    !context
      .select(message("now", "看看", 2000))
      .references.some((r) => r.text === "礼物通知"),
  );
  context.record({...message('control','撤回提示',1500),recallTarget:'missing'});
  assert(!context.select(message('now','看看',2000)).references.some(r=>r.text==='撤回提示'));
  now = 100000;
  assert.equal(context.select(message("now", "看看", 100000)), undefined);
});
test("多余占位符不会漏出；原文中的字面标记保持原样", () => {
  assert.equal(
    protectTranslationTokens("主狍今晚啥活动？").restore(
      "What is happening tonight?__KEEP_0__",
    ),
    "What is happening tonight?",
  );
  const source = "字面 __KEEP_0__ 以及 [笑]";
  const protectedText = protectTranslationTokens(source, ["[笑]"]);
  assert.equal(protectedText.restore(protectedText.text), source);
  assert.throws(
    () => protectTranslationTokens("[笑]", ["[笑]"]).restore("missing"),
    /tokens/,
  );
  const cached = {
    key: "cached",
    source: "今晚有什么活动？",
    target: "en",
    text: "What is happening tonight?__KEEP_7__",
    createdAt: 1,
    eventKey: "one",
  };
  assert.equal(
    validTranslationResult(cached).text,
    "What is happening tonight?",
  );
  assert.equal(cached.text, "What is happening tonight?__KEEP_7__");
});
import { createTranslationQueue } from "../src/translation/queue.ts";
import {
  DEFAULT_TRANSLATION_SETTINGS as defaults,
  translationKey,
} from "../src/translation/model.ts";
test("排队时固定上下文，复用请求，派发前排除已撤回的参考句", async () => {
  const history = createRecentConversation(() => 6000);
  history.record(message("ref", "这鱿鱼用两根签子"));
  history.record(message("kept", "两根签子能撑住", 1500, "4"));
  let complete = [];
  const received = [];
  const settings = {
    ...defaults,
    source: "zh-CN",
    target: "ja",
    enabled: true,
  };
  const queue = createTranslationQueue({
    settings: () => settings,
    cached: () => undefined,
    conversation: (e) => history.select(e),
    status: () => {},
    save: () => {},
    translate: async (text, _t, _s, _e, _c, context) => {
      received.push({ text, context });
      return await new Promise((resolve) => complete.push(resolve));
    },
  });
  const first = queue.request(message("a", "第一条消息", 2000), "ja");
  const second = queue.request(message("b", "第二条消息", 2000), "ja");
  const thirdEvent = message("c", "不用两根签子会断", 3000);
  const third = queue.request(thirdEvent, "ja"),
    duplicate = queue.request(thirdEvent, "ja");
  history.clear();
  queue.removeIds(1, ["ref"]);
  complete.shift()("訳文");
  await first;
  for (let i = 0; i < 10 && received.length < 3; i++)
    await new Promise((r) => setTimeout(r, 0));
  assert.equal(received.length, 3);
  assert.ok(received[2].context);
  assert(!received[2].context.references.some((r) => r.eventId === "ref"));
  while (complete.length) complete.shift()("訳文");
  await Promise.all([second, third, duplicate]);
});
test("队列复用已清理的旧缓存，不重新请求接口", async () => {
  const event = message("old", "主狍今晚啥活动？");
  const settings = {
    ...defaults,
    source: "zh-CN",
    target: "en",
    enabled: true,
  };
  const cached = {
    key: translationKey(event, "en", settings),
    eventKey: "old",
    source: event.text,
    target: "en",
    text: "What is happening tonight?__KEEP_0__",
    createdAt: 1,
  };
  const queue = createTranslationQueue({
    settings: () => settings,
    cached: () => cached,
    status: () => {},
    save: () => {},
    translate: async () => {
      throw Error("must not request");
    },
  });
  assert.equal(
    (await queue.request(event, "en")).text,
    "What is happening tonight?",
  );
});
import { translateText } from "../src/translation/providers.ts";
test("大模型请求仅携带原文参考，不携带内部事件编号；字段翻译不混入聊天", async () => {
  const history = createRecentConversation(() => 5000);
  history.record(message("anchor", "鱿鱼用两根签子撑着", 1000, "2"));
  history.record(message("other", "这张显卡很贵", 1500, "3"));
  const event = message("now", "不用两根签子，会断掉", 2000, "1");
  const conversation = history.select(event);
  let requests = 0;
  for (const provider of ["gemini", "openai", "claude"]) {
    const settings = {
      ...defaults,
      provider,
      source: "zh-CN",
      target: "ja",
      model: ({gemini:"gemini-3.6-flash",openai:"gpt-6-luna",claude:"claude-haiku-5-5"})[provider] ?? "test-model",
    };
    const response = {
      candidates: [
        { content: { parts: [{ text: "串を2本使わないと折れてしまう。" }] } },
      ],
      choices: [{ message: { content: "串を2本使わないと折れてしまう。" } }],
      content: [{ type: "text", text: "串を2本使わないと折れてしまう。" }],
    };
    const transport = async (request) => {
      requests++;
      const messages = request.body.contents ?? request.body.messages;
      const last = messages[messages.length - 1];
      const task = JSON.parse(last.parts?.[0].text ?? last.content);
      assert.equal(task.text, event.text);
      assert.equal(
        task.reference_messages.find((r) => r.text.includes("鱿鱼")).hint,
        "shared_words",
      );
      assert(!JSON.stringify(task.reference_messages).includes("eventKey"));
      assert(!JSON.stringify(task.reference_messages).includes("eventId"));
      return response;
    };
    assert.equal(
      await translateText(
        event.text,
        "ja",
        settings,
        transport,
        [],
        undefined,
        conversation,
      ),
      "串を2本使わないと折れてしまう。",
    );
    await translateText(
      "星光礼物",
      "ja",
      settings,
      async (request) => {
        const messages = request.body.contents ?? request.body.messages;
        const last = messages[messages.length - 1];
        assert.equal(
          JSON.parse(last.parts?.[0].text ?? last.content).reference_messages,
          undefined,
        );
        return response;
      },
      [],
      "gift-name",
      conversation,
    );
  }
  assert.equal(requests, 3);
});
test('同一时间戳的手动重译仍不引用后来收到的话',()=>{
 const history=createRecentConversation(()=>2000);
 const current=message('current','这个呢',1000,'1');
 history.record(message('before','之前收到的消息',1000,'2'));
 history.record(current);
 history.record(message('after','后来收到的消息',1000,'3'));
 const reference=history.select(current).references;
 assert(reference.some(r=>r.text==='之前收到的消息'));
 assert(!reference.some(r=>r.text==='后来收到的消息'));
});
