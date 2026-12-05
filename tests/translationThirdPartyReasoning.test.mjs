import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TRANSLATION_SETTINGS as defaults } from "../src/translation/model.ts";
import { loadLlmModels, clearLlmModels } from "../src/translation/llmModels.ts";
import { translateText } from "../src/translation/providers.ts";

const config = (endpoint, model, provider = "openai") => ({
  ...defaults,
  provider,
  endpoint,
  model,
  source: "zh-CN",
  target: "ja",
  options: { apiSource: "custom" },
});
test("模型列表保留 OpenRouter 推理能力，强制推理选择最低档", async () => {
  const s = config("https://openrouter.ai/api/v1", "vendor/my-alias");
  clearLlmModels(s);
  const rows = await loadLlmModels(s, async () => ({
    data: [
      {
        id: s.model,
        reasoning: {
          supported_efforts: ["high", "low", "minimal"],
          mandatory: true,
        },
      },
    ],
  }));
  assert.deepEqual(rows[0].reasoning, {
    supportedEfforts: ["high", "low", "minimal"],
    mandatory: true,
  });
  await translateText("今天能休息吗？", "ja", s, async (request) => {
    assert.equal(request.body.model, "vendor/my-alias");
    assert.deepEqual(request.body.reasoning, { effort: "minimal" });
    assert.equal(request.body.reasoning_effort, undefined);
    return { choices: [{ message: { content: "今日は休めますか？" } }] };
  });
});
test("不同平台使用各自关闭参数，不把 low 映射为高档", async () => {
  for (const [endpoint, model, field, value] of [
    [
      "https://api.deepseek.com/v1",
      "deepseek-flash",
      "thinking",
      { type: "disabled" },
    ],
    [
      "https://dashscope.aliyuncs.com/compatible-mode/v1",
      "qwen3.6-plus",
      "enable_thinking",
      false,
    ],
    [
      "https://api.siliconflow.cn/v1",
      "deepseek-ai/DeepSeek-V4-Flash",
      "enable_thinking",
      false,
    ],
  ])
    await translateText(
      "今天能休息吗？",
      "ja",
      config(endpoint, model),
      async (request) => {
        assert.deepEqual(request.body[field], value);
        assert.equal(request.body.reasoning_effort, undefined);
        return { choices: [{ message: { content: "今日は休めますか？" } }] };
      },
    );
});
test("未知别名不发送翻译，控制方式只作用于指定地址与别名", async () => {
  const { reasoningProfileKey, resolveTranslationReasoning } =
    await import("../src/translation/llmReasoning.ts");
  const s = config("https://gateway.example/v1", "my-fast-model");
  let calls = 0;
  const transport = async () => {
    calls++;
    return { choices: [{ message: { content: "今日は休めますか？" } }] };
  };
  await assert.rejects(
    translateText("今天能休息吗？", "ja", s, transport),
    /reasoningUnknown/,
  );
  assert.equal(calls, 0);
  s.options.reasoningProfiles = {
    [reasoningProfileKey(s)]: { control: "enable-thinking-off" },
  };
  assert.deepEqual(resolveTranslationReasoning(s).parameters, {
    enable_thinking: false,
  });
  assert.equal(
    resolveTranslationReasoning({ ...s, model: "another" }).state,
    "unknown",
  );
  assert.equal(
    resolveTranslationReasoning({ ...s, endpoint: "https://other.example/v1" })
      .state,
    "unknown",
  );
  await translateText("今天能休息吗？", "ja", s, transport);
  assert.equal(s.model, "my-fast-model");
  assert.equal(calls, 1);
});

test("明确支持 none 时关闭；已知纯思考型号不误发关闭参数", async () => {
  const { resolveTranslationReasoning } =
    await import("../src/translation/llmReasoning.ts");
  const s = config("https://openrouter.ai/api/v1", "vendor/optional");
  await loadLlmModels(
    s,
    async () => ({
      data: [
        { id: s.model, reasoning: { supported_efforts: ["low", "none"] } },
      ],
    }),
    true,
  );
  assert.equal(resolveTranslationReasoning(s).state, "disabled");
  for (const model of [
    "qwen3.7-max-preview",
    "qwen3.7-max-2026-05-17",
    "qwen3.8-2.4t-a95b",
  ])
    assert.equal(
      resolveTranslationReasoning(
        config("https://dashscope.aliyuncs.com/compatible-mode/v1", model),
      ).state,
      "unknown",
      model,
    );
  assert.equal(
    resolveTranslationReasoning(
      config("https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-plus"),
    ).state,
    "disabled",
  );
});

test("平台能力更新后拦住冲突的旧预设，Anthropic 入口使用原生推理字段", async () => {
  const { withReasoningProfile, resolveTranslationReasoning } =
    await import("../src/translation/llmReasoning.ts");
  const s = config("https://openrouter.ai/api/v1", "changed-alias");
  s.options = withReasoningProfile(s, { control: "enable-thinking-off" });
  await loadLlmModels(
    s,
    async () => ({
      data: [
        {
          id: s.model,
          reasoning: { supported_efforts: ["high", "low"], mandatory: true },
        },
      ],
    }),
    true,
  );
  assert.equal(resolveTranslationReasoning(s).state, "unknown");
  let calls = 0;
  await assert.rejects(
    translateText("今天能休息吗？", "ja", s, async () => {
      calls++;
    }),
    /reasoningUnknown/,
  );
  assert.equal(calls, 0);
  const claude = config(s.endpoint, "claude-alias", "claude");
  await loadLlmModels(
    claude,
    async () => ({
      data: [
        {
          id: claude.model,
          reasoning: { supported_efforts: ["high", "low"], mandatory: true },
        },
      ],
    }),
    true,
  );
  assert.deepEqual(resolveTranslationReasoning(claude).parameters, {
    thinking: { type: "adaptive" },
    output_config: { effort: "low" },
  });
  const gemini = config(s.endpoint, "gemini-3.6-flash", "gemini");
  assert.equal(resolveTranslationReasoning(gemini).state, "unknown");
});
