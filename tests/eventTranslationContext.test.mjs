import test from "node:test";
import assert from "node:assert/strict";
import { translateText } from "../src/translation/providers.ts";
import {
  DEFAULT_TRANSLATION_SETTINGS,
  translationKey,
} from "../src/translation/model.ts";
import { createTranslationQueue } from "../src/translation/queue.ts";

const openai = {
  ...DEFAULT_TRANSLATION_SETTINGS,
  provider: "openai",
  endpoint: "http://localhost:9000",
  model: "gpt-6-luna",
};

test("事件术语按四语规范本地转换，不请求翻译服务", async () => {
  for (const [target, text, expected] of [
    ["en", "总督", "Governor"],
    ["ja", "红包", "紅包"],
    ["zh-TW", "主播", "實況主"],
    ["en", "天选福袋", "Lottery"],
  ])
    assert.equal(
      await translateText(
        text,
        target,
        DEFAULT_TRANSLATION_SETTINGS,
        async () => {
          throw Error("must not request");
        },
        [],
        "prize-name",
      ),
      expected,
    );
});

test("事件条件保护术语并给模型提供语境，用户名优先保留", async () => {
  const input = "关注主播总督，粉丝牌达到5级";
  const result = await translateText(
    input,
    "en",
    openai,
    async (request) => {
      const system = request.body.messages[0], user = request.body.messages[request.body.messages.length-1];
      assert.match(system.content, /participation requirements/i);
      assert.match(system.content, /Governor/);
      assert.ok(!user.content.includes("主播"));
      const tokens = user.content.match(/__KEEP_\d+__/g);
      return {
        choices: [{ message: { content: tokens.join(" ") + " level 5" } }],
      };
    },
    ["总督"],
    "participation",
  );
  assert.match(result, /Streamer/);
  assert.match(result, /Fan medal/);
  assert.match(result, /总督/);
  assert.ok(!result.includes("Governor"));
});

test("礼物名与房间标题保留专名和自由表达，不强制拆词替换", async () => {
  for (const context of ["gift-name", "room-title"])
    await translateText(
      "总督的花园",
      "en",
      openai,
      async (request) => {
        assert.equal(JSON.parse(request.body.messages[request.body.messages.length-1].content).text, "总督的花园");
        assert.match(
          request.body.messages[0].content,
          context === "gift-name" ? /gift name/i : /room title/i,
        );
        return { choices: [{ message: { content: "A garden" } }] };
      },
      [],
      context,
    );
});

test("自由弹幕不自动注入项目术语或事件语境", async () => {
  await translateText(
    "总督和红包",
    "en",
    { ...openai, glossary: "橙子 = Orange" },
    async (request) => {
      assert.equal(JSON.parse(request.body.messages[request.body.messages.length-1].content).text, "总督和红包");
      assert.match(request.body.messages[0].content, /Preserve exact logical relations/);
      assert.match(request.body.messages[0].content, /橙子 = Orange/);
      assert.ok(!request.body.messages[0].content.includes("Governor"));
      return { choices: [{ message: { content: "free chat" } }] };
    },
  );
});

test("专用 API 保留原有术语参数，只有支持的服务附加语境", async () => {
  await translateText(
    "总督参与条件",
    "en",
    {
      ...DEFAULT_TRANSLATION_SETTINGS,
      provider: "deepl",
      options: { glossaryId: "user-terms", context: "User context" },
    },
    async (request) => {
      if(request.method === "GET") return ["zh","en"].map(lang=>({lang,usable_as_source:true,usable_as_target:true,features:{glossary:{}}}));
      assert.equal(request.body.glossary_id, "user-terms");
      assert.match(request.body.context, /participation requirements/i);
      assert.match(request.body.context, /User context/);
      return { translations: [{ text: request.body.text[0] }] };
    },
    [],
    "participation",
  );
  await translateText(
    "总督参与条件",
    "en",
    {...DEFAULT_TRANSLATION_SETTINGS,source:'zh-CN'},
    async (request) => {
      const query = new URL(request.url).searchParams;
      assert.match(query.get("q"), /__KEEP_0__/);
      assert.ok(!query.get("q").includes("participation requirements"));
      return {
        responseStatus: 200,
        responseData: { translatedText: query.get("q") },
      };
    },
    [],
    "participation",
  );
});

test("队列传递字段语境，旧自由正文缓存键保持不变", async () => {
  const event = {
    id: "context",
    roomId: 1,
    ts: 1,
    msgType: 0,
    text: "条件",
    translationContext: "participation",
  };
  const queue = createTranslationQueue({
    settings: () => DEFAULT_TRANSLATION_SETTINGS,
    cached: () => undefined,
    save: () => {},
    status: () => {},
    translate: async (text, target, settings, tokens, context) => {
      assert.equal(context, "participation");
      return "Rules";
    },
  });
  assert.ok(await queue.request(event, "en", true));
  const plain = { ...event };
  delete plain.translationContext;
  assert.notEqual(
    translationKey(event, "en", DEFAULT_TRANSLATION_SETTINGS),
    translationKey(plain, "en", DEFAULT_TRANSLATION_SETTINGS),
  );
});

test("用户明确设置的事件术语覆盖默认译名，自由正文仍由服务处理", async () => {
  const settings = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    glossary: "总督 = Custom Governor",
  };
  assert.equal(
    await translateText(
      "总督",
      "en",
      settings,
      async () => {
        throw Error("must not request");
      },
      [],
      "prize-name",
    ),
    "Custom Governor",
  );
});

test("各事件字段语境传给三种大模型，原有设置与用户指令保留", async () => {
  const responses = {
    openai: { choices: [{ message: { content: "Translated" } }] },
    gemini: { candidates: [{ content: { parts: [{ text: "Translated" }] } }] },
    claude: { content: [{ type: "text", text: "Translated" }] },
  };
  for (const provider of Object.keys(responses))
    for (const context of [
      "gift-name",
      "blind-box-name",
      "prize-name",
      "participation",
      "achievement",
      "system-reason",
      "system-title",
      "system-scope",
      "room-title",
      "category",
    ]) {
      await translateText(
        "测试内容",
        "en",
        { ...openai, provider, model: {openai: 'gpt-6-luna', gemini: 'gemini-3.6-flash', claude: 'claude-haiku-5-5'}[provider], prompt: "Use concise language." },
        async (request) => {
          const instructions =
            request.body.system ??
            request.body.systemInstruction?.parts[0].text ??
            request.body.messages[0].content;
          assert.match(instructions, /Translate this event field/);
          assert.match(instructions, /Use concise language/);
          assert.ok(!instructions.startsWith("Translate live chat"));
          return responses[provider];
        },
        [],
        context,
      );
    }
});

test("混合文字同语种回退仍应用事件术语，英文术语不匹配其他单词内部", async () => {
  assert.equal(
    await translateText(
      "总督 joined",
      "en",
      {...DEFAULT_TRANSLATION_SETTINGS,source:'en'},
      async () => {
        throw Error("must not request");
      },
      [],
      "system-title",
      "system-scope",
    ),
    "Governor joined",
  );
  await translateText(
    "Modular event",
    "ja",
    openai,
    async (request) => {
      assert.equal(JSON.parse(request.body.messages[request.body.messages.length-1].content).text, "Modular event");
      return { choices: [{ message: { content: "モジュール" } }] };
    },
    [],
    "system-title",
  );
});

test("成就与荣耀等级采用审核过的专业词", async () => {
  for (const [text, target, expected] of [
    ["成就", "en", "Achievement"],
    ["荣耀等级", "en", "Wealth level"],
    ["成就", "ja", "実績"],
  ])
    assert.equal(
      await translateText(
        text,
        target,
        DEFAULT_TRANSLATION_SETTINGS,
        async () => {
          throw Error("must not request");
        },
        [],
        "achievement",
      ),
      expected,
    );
});

test("常用活动奖品和必需礼物使用确定译名", async () => {
  for (const [text, target, context, expected] of [
    ["瓜子红包", "en", "prize-name", "Coin redpocket"],
    ["瓜子红包", "ja", "prize-name", "コイン紅包"],
    ["小心心", "en", "gift-name", "Little Heart"],
  ])
    assert.equal(
      await translateText(
        text,
        target,
        DEFAULT_TRANSLATION_SETTINGS,
        async () => {
          throw Error("must not request");
        },
        [],
        context,
      ),
      expected,
    );
});

test("封禁时区说明随事件语言转换，时间数值保持北京时间", async () => {
  const { formatRoomLockExpiry } = await import("../src/protocol/roomLock.ts");
  const { translateEventLabel } =
    await import("../src/translation/eventFields.ts");
  const time = Date.UTC(2026, 11, 2, 6, 0, 0);
  assert.equal(formatRoomLockExpiry(time), "2026-12-02 14:00:00（北京时间）");
  assert.equal(
    formatRoomLockExpiry(time, (text) => translateEventLabel(text, "en")),
    "2026-12-02 14:00:00 (UTC+8)",
  );
  assert.equal(
    formatRoomLockExpiry(time, (text) => translateEventLabel(text, "ja")),
    "2026-12-02 14:00:00 (UTC+8)",
  );
});

test("事件缓存记录采用的术语，旧的自由翻译结果不遮盖新译名", () => {
  const event = {
    id: "known-prize",
    roomId: 0,
    ts: 0,
    msgType: 0,
    text: "瓜子红包",
    translationContext: "prize-name",
  };
  assert.match(
    translationKey(event, "en", DEFAULT_TRANSLATION_SETTINGS),
    /Coin redpocket/,
  );
});


test('仅简繁中文保留北京时间名称，其他目标语言只显示 UTC+8',async()=>{
 const {formatRoomLockExpiry}=await import('../src/protocol/roomLock.ts');
 const {translateEventLabel}=await import('../src/translation/eventFields.ts');
 const time=Date.UTC(2026,11,2,6,0,0);
 for(const language of ['en','ja','ko','es','fr','de','ru','pt'])
 assert.equal(formatRoomLockExpiry(time,text=>translateEventLabel(text,language)),'2026-12-02 14:00:00 (UTC+8)');
 assert.equal(formatRoomLockExpiry(time,text=>translateEventLabel(text,'zh-TW')),'2026-12-02 14:00:00（北京時間）');
});
