import test from "node:test";
import assert from "node:assert/strict";
import { translateText } from "../src/translation/providers.ts";
import { DEFAULT_TRANSLATION_SETTINGS as defaults } from "../src/translation/model.ts";
const source = "今天可以早点休息吗？";
const cases = [
  ["ja", "Japanese", "今日は早めに休めますか？"],
  ["ko", "Korean", "오늘은 조금 일찍 쉴 수 있나요?"],
  ["en", "English", "Can we rest a little earlier today?"],
  ["zh-CN", "Simplified Chinese", "今天可以早点休息吗？"],
  ["zh-TW", "Traditional Chinese", "今天可以早點休息嗎？"],
];
const response = (provider, text) =>
  provider === "gemini"
    ? {
        candidates: [
          {
            finishReason: "STOP",
            content: { role: "model", parts: [{ text }] },
          },
        ],
      }
    : provider === "claude"
      ? { content: [{ type: "text", text }] }
      : {
          choices: [
            {
              message: { role: "assistant", content: text },
              finish_reason: "stop",
            },
          ],
        };
test("三种大模型请求明确绑定本次目标语言和正文，并示范只返回译文", async () => {
  for (const provider of ["gemini", "openai", "claude"])
    for (const [target, name, answer] of cases) {
      const settings = {
        ...defaults,
        provider,
        source: "zh-CN",
        target,
        model: ({gemini:"gemini-3.6-flash",openai:"gpt-6-luna",claude:"claude-haiku-5-5"})[provider] ?? "test-model",
        prompt: "Keep the tone casual.",
      };
      const translated = await translateText(
        source,
        target,
        settings,
        async (request) => {
          const messages =
            provider === "gemini"
              ? request.body.contents
              : request.body.messages;
          const actual = messages[messages.length - 1];
          const content =
            provider === "gemini" ? actual.parts[0].text : actual.content;
          const task = JSON.parse(content);
          assert.equal(task.text, source);
          assert.equal(task.target_language, `${name} (${target})`);
          assert.equal(task.source_language, "Simplified Chinese (zh-CN)");
          const example = messages.find(
            (m) => m.role === (provider === "gemini" ? "model" : "assistant"),
          );
          assert.ok(example, "translation example missing");
          return response(provider, answer);
        },
      );
      assert.equal(translated, answer);
    }
});
test("Gemini 只读取最终译文，不将英文思考摘要混入结果", async () => {
  const result = await translateText(
    source,
    "ja",
    { ...defaults, provider: "gemini", source: "zh-CN" },
    async () => ({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            role: "model",
            parts: [
              {
                thought: true,
                text: "The user asks whether they can rest earlier today. I should translate this into Japanese.",
              },
              { text: "今日は早めに休めますか？" },
            ],
          },
        },
      ],
    }),
  );
  assert.equal(result, "今日は早めに休めますか？");
});
test("Gemini 没有最终文本时不把思考摘要当成译文", async () => {
  await assert.rejects(
    translateText(
      source,
      "ja",
      { ...defaults, provider: "gemini", source: "zh-CN" },
      async () => ({
        candidates: [
          {
            finishReason: "MAX_TOKENS",
            content: {
              parts: [
                {
                  thought: true,
                  text: "Considering the requested translation.",
                },
              ],
            },
          },
        ],
      }),
    ),
    /empty/,
  );
});
