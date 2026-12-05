import test from "node:test";
import assert from "node:assert/strict";
import { translateText } from "../src/translation/providers.ts";
import { DEFAULT_TRANSLATION_SETTINGS as defaults } from "../src/translation/model.ts";

test("平台缓存只统计返回的用量，缺失数据与明确零命中分开", async () => {
  const usage = await import("../src/translation/usage.ts");
  usage.resetTranslationUsage();
  for (const [provider, metadata] of [
    [
      "gemini",
      {
        usageMetadata: { promptTokenCount: 900, cachedContentTokenCount: 600, thoughtsTokenCount: 0 },
      },
    ],
    [
      "openai",
      {
        usage: {
          prompt_tokens: 900,
          prompt_tokens_details: { cached_tokens: 600 },
        },
      },
    ],
    [
      "claude",
      {
        usage: {
          input_tokens: 200,
          cache_read_input_tokens: 600,
          cache_creation_input_tokens: 100,
        },
      },
    ],
    [
      "gemini",
      { usageMetadata: { promptTokenCount: 900, cachedContentTokenCount: 0 } },
    ],
    ["gemini", {}],
  ]) {
    await translateText(
      "今天能休息吗？",
      "ja",
      { ...defaults, provider, model: ({gemini:"gemini-3.6-flash",openai:"gpt-6-luna",claude:"claude-haiku-5-5"})[provider] ?? "test-model", source: "zh-CN" },
      async (request) => {
        assert.equal(request.body.cache_control, undefined);
        assert.equal(request.body.cachedContent, undefined);
        return {
          ...metadata,
          candidates: [
            { content: { parts: [{ text: "今日は休めますか？" }] } },
          ],
          choices: [{ message: { content: "今日は休めますか？" } }],
          content: [{ type: "text", text: "今日は休めますか？" }],
        };
      },
    );
  }
  const stats = usage.translationUsage();
  const gemini = stats.find((row) => row.provider === "gemini");
  assert.equal(gemini.responses, 3);
  assert.equal(gemini.cacheReportedResponses, 2);
  assert.equal(gemini.cacheHitResponses, 1);
  assert.equal(gemini.cachedInputTokens, 600);
  assert.equal(gemini.inputTokens, 1800);
  assert.equal(gemini.reasoningReportedResponses, 1);
  assert.equal(gemini.reasoningTokens, 0);
  assert.equal(gemini.lastReasoningState, "minimum");
  assert.equal(gemini.lastReasoningLevel, "MINIMAL");
  assert.equal(stats.find((row) => row.provider === "claude").inputTokens, 900);
  assert.equal(
    stats.find((row) => row.provider === "claude").cacheWriteInputTokens,
    100,
  );
  assert.equal(
    stats.find((row) => row.provider === "openai").cachedInputTokens,
    600,
  );
  gemini.responses = 999;
  assert.equal(
    usage.translationUsage().find((row) => row.provider === "gemini").responses,
    3,
  );
});
