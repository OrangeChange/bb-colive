import test from "node:test";
import assert from "node:assert/strict";
import {
  advancedOptionSupport,
  loadDeepLLanguages,
} from "../src/translation/advancedOptions.ts";
import { DEFAULT_TRANSLATION_SETTINGS } from "../src/translation/model.ts";
import { translateText } from "../src/translation/providers.ts";
const languages = [
  {
    lang: "en",
    usable_as_source: true,
    usable_as_target: false,
    features: { glossary: { status: "stable" } },
  },
  {
    lang: "en-US",
    usable_as_source: false,
    usable_as_target: true,
    features: { glossary: { status: "stable" } },
  },
  {
    lang: "ja",
    usable_as_source: true,
    usable_as_target: true,
    features: {
      glossary: { status: "stable" },
      formality: { status: "stable" },
      style_rules: { status: "stable" },
    },
  },
  { lang: "ko", usable_as_source: true, usable_as_target: true, features: {} },
];
test("DeepL 读取当前文本翻译能力，区分来源与目标及可选特性", async () => {
  const s = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    provider: "deepl",
    source: "en",
    target: "ja",
    endpoint: "http://localhost:5095",
  };
  const result = await loadDeepLLanguages(s, async (r) => {
    assert.match(r.url, /v3\/languages\?resource=translate_text$/);
    assert.equal(r.method, "GET");
    return languages;
  });
  assert.equal(advancedOptionSupport(s, result).glossary, true);
  assert.equal(advancedOptionSupport(s, result).formality, true);
  assert.equal(
    advancedOptionSupport({ ...s, target: "en" }, result).formality,
    false,
  );
  assert.equal(
    advancedOptionSupport({ ...s, target: "ko" }, result).glossary,
    false,
  );
});
test("已存但不适用的 DeepL 设置不发送且不改写配置", async () => {
  const s = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    provider: "deepl",
    source: "en",
    target: "ko",
    endpoint: "http://localhost:5096",
    prompt: "Keep it concise",
    options: {
      glossaryId: "terms",
      styleId: "style",
      formality: "prefer_more",
    },
  };
  await translateText("Hello everyone", "ko", s, async (r) => {
    if (r.method === "GET") return languages;
    assert.equal(r.body.glossary_id, undefined);
    assert.equal(r.body.style_id, undefined);
    assert.equal(r.body.formality, undefined);
    assert.equal(r.body.custom_instructions, undefined);
    return { translations: [{ text: "안녕하세요" }] };
  });
  assert.equal(s.options.glossaryId, "terms");
  assert.equal(s.prompt, "Keep it concise");
});
test("微软词典、有道领域及备用来源按方向生效", async () => {
  const s = { ...DEFAULT_TRANSLATION_SETTINGS, source: "ja", target: "ko" };
  assert.equal(
    advancedOptionSupport({ ...s, provider: "microsoft" }).glossary,
    false,
  );
  assert.equal(
    advancedOptionSupport({ ...s, provider: "microsoft", source: "en" })
      .glossary,
    true,
  );
  assert.equal(
    advancedOptionSupport({ ...s, provider: "microsoft", source: "auto" })
      .suggestedSource,
    true,
  );
  assert.equal(
    advancedOptionSupport({ ...s, provider: "youdao" }).domain,
    false,
  );
  assert.equal(
    advancedOptionSupport({
      ...s,
      provider: "youdao",
      source: "zh-CN",
      target: "en",
    }).domain,
    true,
  );
  await translateText(
    "配信へようこそ",
    "ko",
    {
      ...s,
      provider: "youdao",
      options: { appId: "sample", domain: "game", fallback: false },
    },
    async (r) => {
      assert.equal(r.body.domain, undefined);
      assert.equal(r.body.rejectFallback, undefined);
      return { errorCode: "0", translation: ["환영합니다"] };
    },
  );
});
