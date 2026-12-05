import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TRANSLATION_SETTINGS as defaults } from "../src/translation/model.ts";
import {
  llmService,
  llmModel,
  loadLlmModels,
  cachedLlmModels,
  clearLlmModels,
} from "../src/translation/llmModels.ts";
import { translateText } from "../src/translation/providers.ts";
const config = (provider, patch = {}) => ({ ...defaults, provider, ...patch });
test("官方默认与自定义地址保留已有模型", () => {
  for (const [provider, model] of [
    ["openai", "gpt-6-luna"],
    ["gemini", "gemini-3.5-flash-lite"],
    ["claude", "claude-haiku-5-5"],
  ]) {
    assert.equal(llmService(config(provider)).official, true);
    assert.equal(llmService(config(provider, {endpoint: llmService(config(provider)).endpoint, options: {apiSource:"custom"}})).official, false);
    assert.equal(llmModel(config(provider)), model);
    assert.equal(llmModel(config(provider, { model: "mine" })), "mine");
    assert.equal(
      llmModel(config(provider, { endpoint: "https://example.com/api" })),
      "",
    );
    assert.equal(
      llmService(config(provider, { options: { apiSource: "custom" } }))
        .endpoint,
      "",
    );
  }
});
test("Gemini 分页、保留准确版本并排除已知非文本模型", async () => {
  const s = config("gemini", { endpoint: "https://gemini.example/v1beta" });
  clearLlmModels(s);
  const calls = [];
  const rows = await loadLlmModels(s, async (r) => {
    calls.push(r);
    return calls.length === 1
      ? {
          models: [
            {
              name: "models/version-001",
              displayName: "Version",
              baseModelId: "version",
              supportedGenerationMethods: ["generateContent"],
            },
            { name: "models/genie-4" },
            { name: "models/no-actions", supportedGenerationMethods: [] },
            { name: "models/live-only", supportedGenerationMethods: ["bidiGenerateContent"] },
            {
              name: "models/embedding-1",
              supportedGenerationMethods: ["embedContent"],
            },
            {
              name: "models/gemini-image",
              supportedGenerationMethods: ["generateContent"],
            },
          ],
          nextPageToken: "next",
        }
      : {
          models: [
            {
              name: "models/another",
              supportedGenerationMethods: ["generateContent"],
            },
          ],
        };
  });
  assert.deepEqual(
    rows.map((r) => r.id),
    ["version-001", "another"],
  );
  assert.equal(new URL(calls[1].url).searchParams.get("pageToken"), "next");
  assert.ok(calls.every((r) => r.method === "GET" && !r.body));
  assert.deepEqual(cachedLlmModels(s), rows);
  await loadLlmModels(s, () => {
    throw Error("cache missed");
  });
  clearLlmModels(s);
  assert.equal(cachedLlmModels(s), undefined);
});
test("Anthropic 分页和 OpenAI 列表；无法读取时不更改配置", async () => {
  const s = config("claude", { endpoint: "https://claude.example/v1" });
  let count = 0;
  const rows = await loadLlmModels(s, async (r) => {
    count++;
    if (count === 2)
      assert.equal(new URL(r.url).searchParams.get("after_id"), "first");
    return count === 1
      ? {
          data: [{ id: "first", display_name: "First" }],
          has_more: true,
          last_id: "first",
        }
      : { data: [{ id: "second" }], has_more: false };
  });
  assert.equal(rows.length, 2);
  const open = config("openai", {
    endpoint: "https://open.example/v1",
    model: "my-model",
  });
  assert.deepEqual(
    (
      await loadLlmModels(open, async () => ({
        data: [
          { id: "text-model" },
          { id: "text-embedding-3-small" },
          { id: "whisper-1" },
          { id: "dall-e-3" },
        ],
      }))
    ).map((r) => r.id),
    ["text-model"],
  );
  const before = structuredClone(open);
  await assert.rejects(
    loadLlmModels(
      open,
      async () => {
        throw Error("credentials");
      },
      true,
    ),
    /credentials/,
  );
  assert.deepEqual(open, before);
  await assert.rejects(
    loadLlmModels(open, async () => ({ unexpected: [] }), true),
    /modelsUnavailable/,
  );
});
test("官方默认请求与手填模型均沿用正确接口，不消耗翻译额度", async () => {
  for (const provider of ["openai", "gemini", "claude"]) {
    const s = config(provider, { source: "en" });
    let request;
    const text = await translateText("Hello", "ja", s, async (r) => {
      request = r;
      return {
        choices: [{ message: { content: "こんにちは" } }],
        candidates: [{ content: { parts: [{ text: "こんにちは" }] } }],
        content: [{ type: "text", text: "こんにちは" }],
      };
    });
    assert.equal(text, "こんにちは");
    assert.ok(request.url.startsWith(llmService(s).endpoint));
    assert.ok(JSON.stringify(request).includes(llmModel(s)));
    if (provider === "openai")
      assert.equal(request.body.reasoning_effort, "none");
    if (provider === "claude")
      assert.equal(request.body.thinking.type, "disabled");
  }
});

test("更换密钥后迟到的列表不进入缓存", async () => {
  const s = config("gemini", { endpoint: "https://late.example/v1beta" });
  let resolve;
  const pending = loadLlmModels(
    s,
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  clearLlmModels(s);
  resolve({
    models: [
      { name: "models/old", supportedGenerationMethods: ["generateContent"] },
    ],
  });
  await pending;
  assert.equal(cachedLlmModels(s), undefined);
});
