import test from "node:test";
import assert from "node:assert/strict";
import { translateText } from "../src/translation/providers.ts";
import { llmModel } from "../src/translation/llmModels.ts";
import { DEFAULT_TRANSLATION_SETTINGS as defaults } from "../src/translation/model.ts";
import { createTranslationQueue } from "../src/translation/queue.ts";
import { MsgType } from "../src/protocol/eventTypeCodes.ts";

async function capture(provider, model, target = "ja", context) {
  const settings = {
    ...defaults,
    provider,
    model,
    source: "zh-CN",
    glossary: "测试 = test",
    prompt: "Keep it casual.",
  };
  const before = structuredClone(settings);
  let body;
  const answer = {
    ja: "今日は休めますか？",
    en: "Can we rest today?",
    ko: "오늘 쉴 수 있나요?",
    "zh-CN": "今天能休息吗？",
    "zh-TW": "今天能休息嗎？",
  }[target];
  await translateText(
    "今天能休息吗？",
    target,
    settings,
    async (request) => {
      body = request.body;
      return {
        candidates: [{ content: { parts: [{ text: answer }] } }],
        choices: [{ message: { content: answer } }],
        content: [{ type: "text", text: answer }],
      };
    },
    [],
    context,
  );
  assert.deepEqual(settings, before);
  return body;
}

test("默认 Gemini 更新且保留已有选择", () => {
  assert.equal(
    llmModel({ ...defaults, provider: "gemini" }),
    "gemini-3.6-flash",
  );
  assert.equal(
    llmModel({
      ...defaults,
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
    }),
    "gemini-3.5-flash-lite",
  );
});

test("五种目标语言采用四原则和两组上下文示例", async () => {
  for (const target of ["ja", "en", "ko", "zh-CN", "zh-TW"]) {
    const body = await capture("gemini", "gemini-3.6-flash", target);
    const system = body.systemInstruction.parts[0].text;
    assert.match(system, /Understand Before Translating/);
    assert.match(system, /When it remains uncertain, preserve the uncertainty/);
    assert.doesNotMatch(system, /YYGQ/);
    assert.ok(system.includes("测试 = test"));
    assert.ok(system.includes("Keep it casual."));
    assert.equal(body.contents.length, 5);
    const first = JSON.parse(body.contents[0].parts[0].text);
    assert.equal(first.text, "这波太有节目效果了");
    assert.equal(first.reference_messages.length, 1);
    assert.equal(
      JSON.parse(body.contents[2].parts[0].text).text,
      "还是 __KEEP_0__ 看着舒服",
    );
    assert.ok(body.contents[3].parts[0].text.includes("__KEEP_0__"));
    assert.ok(!body.contents[3].parts[0].text.includes("__KEEP_1__"));
    assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, "MINIMAL");
  }
});

test("切换模型后使用对应最低档，未知模型不附加不支持参数", async () => {
  for (const [provider, model, expected] of [
    [
      "gemini",
      "gemini-3.5-flash-lite",
      { generationConfig: { thinkingConfig: { thinkingLevel: "MINIMAL" } } },
    ],
    [
      "gemini",
      "gemini-3.8-flash",
      { generationConfig: { thinkingConfig: { thinkingLevel: "LOW" } } },
    ],
    ["openai", "gpt-6-luna", { reasoning_effort: "none" }],
    ["openai", "gpt-6.2-astra", { reasoning_effort: "low" }],
    ["openai", "gpt-5", { reasoning_effort: "minimal" }],
    [
      "claude",
      "claude-haiku-5-5",
      { thinking: { type: "disabled" }, output_config: { effort: "low" } },
    ],
    [
      "claude",
      "claude-sonnet-5-5",
      { thinking: { type: "between_tools" }, output_config: { effort: "low" } },
    ],
    [
      "claude",
      "claude-opus-5-5",
      { thinking: { type: "adaptive" }, output_config: { effort: "low" } },
    ],
  ]) {
    const body = await capture(provider, model);
    for (const [key, value] of Object.entries(expected))
      assert.deepEqual(body[key], value, model);
  }
  for (const provider of ["gemini", "openai", "claude"])
    await assert.rejects(capture(provider, "my-custom-model"), /reasoningUnknown/);
});

test("语音模板保留专用格式，不加入聊天示例", async () => {
  const body = await capture(
    "gemini",
    "gemini-3.6-flash",
    "ja",
    "voice-template",
  );
  assert.match(body.systemInstruction.parts[0].text, /TTS template/);
  assert.equal(body.contents.length, 1);
  assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, "MINIMAL");
});

test("自动、手动和重新翻译共用新提示词与推理策略", async () => {
  const settings = {
    ...defaults,
    provider: "gemini",
    model: "gemini-3.6-flash",
    source: "zh-CN",
    target: "ja",
    enabled: true,
  };
  const results = new Map();
  let requests = 0;
  const queue = createTranslationQueue({
    settings: () => settings,
    cached: (key) => results.get(key),
    save: (result) => results.set(result.key, result),
    status: () => {},
    translate: (text, target, config, emotes, context, conversation) =>
      translateText(
        text,
        target,
        config,
        async (request) => {
          requests++;
          assert.match(
            request.body.systemInstruction.parts[0].text,
            /Understand Before Translating/,
          );
          assert.equal(
            request.body.generationConfig.thinkingConfig.thinkingLevel,
            "MINIMAL",
          );
          return {
            candidates: [
              { content: { parts: [{ text: "今日は休めますか？" }] } },
            ],
          };
        },
        emotes,
        context,
        conversation,
      ),
  });
  const event = {
    id: "automatic",
    roomId: 1,
    ts: Date.now(),
    msgType: MsgType.Danmu,
    text: "今天能休息吗？",
    user: { uid: "1", uname: "观众" },
  };
  assert.ok(await queue.request(event, "ja"));
  assert.ok(await queue.request({ ...event, id: "manual" }, "ja", true));
  assert.ok(await queue.request(event, "ja", true, true));
  assert.equal(requests, 2);
});
