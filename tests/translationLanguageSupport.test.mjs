import test from "node:test";
import assert from "node:assert/strict";
import {
  availableTranslationLanguages,
  loadLibreLanguages,
  unsupportedLanguagePair,
} from "../src/translation/languageSupport.ts";
import {
  DEFAULT_TRANSLATION_SETTINGS,
  detectTranslationLanguage,
} from "../src/translation/model.ts";
import { translateText } from "../src/translation/providers.ts";
import { createTranslationQueue } from "../src/translation/queue.ts";

const settings = {
  ...DEFAULT_TRANSLATION_SETTINGS,
  provider: "caiyun",
  source: "en",
  target: "ja",
};
test('扩展语言只用于来源，不能作为新翻译目标',async()=>{
  assert.ok(availableTranslationLanguages({...settings,provider:'mymemory'},'source').includes('fr'));
  assert.equal(availableTranslationLanguages({...settings,provider:'mymemory'},'target').includes('fr'),false);
  await assert.rejects(translateText('Hello everyone','fr',{...settings,provider:'mymemory',source:'en'},async()=>{throw Error('不应请求')}),/languagePair/);
});
test("明确来源隐藏彩云不支持的方向，自动来源提供可用目标并集", () => {
  assert.deepEqual(availableTranslationLanguages(settings, "source"), [
    "zh-CN",
    "zh-TW",
    "en",
    "ja",
    "ko",
  ]);
  assert.deepEqual(
    availableTranslationLanguages({ ...settings, source: "fr" }, "target"),
    [],
  );
  assert.deepEqual(availableTranslationLanguages(settings, "target"), [
    "zh-CN",
    "zh-TW",
  ]);
  assert.deepEqual(
    availableTranslationLanguages({ ...settings, source: "auto" }, "target"),
    ["zh-CN", "zh-TW", "en", "ja", "ko"],
  );
  assert.ok(
    availableTranslationLanguages(
      { ...settings, source: "zh-CN" },
      "target",
    ).includes("ko"),
  );
});
test("LibreTranslate 使用实例实际代码和 targets，不猜测繁中代码", async () => {
  const s = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    provider: "libretranslate",
    source: "en",
    target: "zh-TW",
    endpoint: "http://localhost:5091/prefix",
  };
  const response = [
    { code: "en", targets: ["zh-Hans", "zh-Hant"] },
    { code: "zh-Hans", targets: ["en"] },
    { code: "zh-Hant", targets: ["en"] },
  ];
  const calls = [];
  const transport = async (request) => {
    calls.push(request);
    return request.method === "GET" ? response : { translatedText: "歡迎" };
  };
  const languages = await loadLibreLanguages(s, transport);
  assert.match(calls[0].url, /prefix\/languages$/);
  assert.deepEqual(availableTranslationLanguages(s, "target", languages), [
    "zh-CN",
    "zh-TW",
  ]);
  assert.equal(await translateText("Welcome", "zh-TW", s, transport), "歡迎");
  assert.equal(calls.at(-1).body.target, "zh-Hant");
  assert.equal(calls.at(-1).body.source, "en");
});
test("实例不支持的语言在发翻译请求前报告，已有选择不被改写", async () => {
  const s = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    provider: "libretranslate",
    source: "auto",
    target: "ja",
    endpoint: "http://localhost:5092",
  };
  await assert.rejects(
    translateText("欢迎", "ja", s, async (request) => {
      assert.equal(request.method, "GET");
      return [
        { code: "en", targets: ["zh"] },
        { code: "zh", targets: ["en"] },
      ];
    }),
    /languagePair/,
  );
  assert.equal(s.target, "ja");
});
test("简繁识别及不确定短句不会默认英语", () => {
  assert.equal(detectTranslationLanguage("歡迎來到直播間"), "zh-TW");
  assert.equal(detectTranslationLanguage("欢迎来到直播间"), "zh-CN");
  assert.equal(detectTranslationLanguage("Bonjour tout le monde"), "fr");
  assert.equal(detectTranslationLanguage("lol"), undefined);
});
test("自动繁中转简中不被共享队列跳过", async () => {
  let calls = 0;
  const q = createTranslationQueue({
    settings: () => ({ ...DEFAULT_TRANSLATION_SETTINGS, enabled: true }),
    cached: () => undefined,
    save: () => {},
    status: () => {},
    translate: async () => {
      calls++;
      return "欢迎";
    },
  });
  assert.ok(
    await q.request(
      { id: "tw", roomId: 1, ts: 1, msgType: 0, text: "歡迎來到直播間" },
      "zh-CN",
    ),
  );
  assert.equal(calls, 1);
});
test("MyMemory 对法语使用真实来源，不确定的来源提示手动选择", async () => {
  let request;
  await translateText(
    "Bonjour tout le monde",
    "en",
    DEFAULT_TRANSLATION_SETTINGS,
    async (r) => {
      request = r;
      return {
        responseStatus: 200,
        responseData: { translatedText: "Hello everyone" },
      };
    },
  );
  assert.equal(new URL(request.url).searchParams.get("langpair"), "fr|en");
  await assert.rejects(
    translateText("lol", "en", DEFAULT_TRANSLATION_SETTINGS, async () => {
      throw Error("must not request");
    }),
    /sourceUnknown/,
  );
});
test("自动来源遇到不支持的方向在请求前报错", async () => {
  await assert.rejects(
    translateText(
      "配信へようこそ",
      "en",
      { ...settings, source: "auto" },
      async () => {
        throw Error("must not request");
      },
    ),
    /languagePair\|caiyun\|ja\|en/,
  );
});
test("连续相同错误只报告一次，改变配置后可以重新提示", async () => {
  let s = { ...settings, source: "auto", target: "en", enabled: true };
  const errors = [];
  const q = createTranslationQueue({
    settings: () => s,
    cached: () => undefined,
    save: () => {},
    status: (_, error) => {
      if (error) errors.push(error);
    },
    translate: async () => {
      throw unsupportedLanguagePair("caiyun", "ja", s.target);
    },
  });
  const event = { id: "1", roomId: 1, ts: 1, msgType: 0, text: "配信です" };
  await q.request(event, "en");
  await q.request({ ...event, id: "2" }, "en");
  assert.equal(errors.length, 1);
  await q.request({ ...event, id: "voice" }, "en", true);
  assert.equal(errors.length, 1);
  q.clearReportedErrors();
  await q.request({ ...event, id: "retry" }, "en", true);
  assert.equal(errors.length, 2);
  s = { ...s, target: "ko" };
  await q.request({ ...event, id: "3" }, "ko");
  assert.equal(errors.length, 3);
});
