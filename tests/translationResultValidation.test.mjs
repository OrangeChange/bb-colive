import test from "node:test";
import assert from "node:assert/strict";
import { translationResultIssue } from "../src/translation/resultValidation.ts";
test("按目标语言拦截明确错语种，保留短词和共用文字", () => {
  for (const target of ["ja", "ko", "zh-CN", "zh-TW"])
    assert.equal(
      translationResultIssue(
        "欢迎大家来到今天的直播间",
        "Welcome to our live stream today, thank you for watching!",
        target,
      ),
      "resultLanguage",
    );
  assert.equal(
    translationResultIssue(
      "欢迎大家来到今天的直播间",
      "欢迎大家来到今天的直播间",
      "ja",
    ),
    "resultUntranslated",
  );
  assert.equal(
    translationResultIssue(
      "咱们每天播十一个小时肯定啊",
      "咱们每天播十一个小时肯定啊",
      "ja",
    ),
    "resultUntranslated",
  );
  assert.equal(
    translationResultIssue(
      "你好世界欢迎来到直播间",
      "今日は配信を見てくれてありがとうございます",
      "en",
    ),
    "resultLanguage",
  );
  for (const [text, target] of [
    ["東京", "ja"],
    ["mua", "ja"],
    ["Hoshimi Baby", "ja"],
    ["Red Dead Redemption Game of the Year Edition", "ja"],
    ["生日快乐", "ja"],
    ["今天直播", "zh-TW"],
  ])
    assert.equal(translationResultIssue(text, text, target), undefined, text);
  for (const [text, target] of [
    ["今日は配信を見てくれてありがとうございます", "ja"],
    ["오늘 방송에 와 주셔서 감사합니다", "ko"],
    ["Welcome to our live stream today!", "en"],
    ["欢迎大家来到今天的直播间", "zh-CN"],
    ["歡迎大家來到今天的直播間", "zh-TW"],
  ])
    assert.equal(
      translationResultIssue("source content for translation", text, target),
      undefined,
      text,
    );
});
import {
  DEFAULT_TRANSLATION_SETTINGS as defaults,
  translationKey,
} from "../src/translation/model.ts";
import { translateText } from "../src/translation/providers.ts";
import { createTranslationQueue } from "../src/translation/queue.ts";
import { MsgType } from "../src/protocol/eventTypeCodes.ts";
import { findTranslation } from "../src/translation/store.ts";
const original = "咱们每天播十一个小时肯定啊";
const wrong = "We will stream for eleven hours every day, thank you!";
const event = {
  id: "language-test",
  roomId: 1,
  ts: 1,
  msgType: MsgType.Danmu,
  text: original,
};
test("LLM 与通用接口使用同一结果校验；请求明确完整目标语言", async () => {
  for (const provider of ["gemini", "openai", "claude", "http"]) {
    const settings = {
      ...defaults,
      provider,
      source: "zh-CN",
      target: "ja",
      endpoint: "https://example.com/api",
      model: ({gemini:"gemini-3.6-flash",openai:"gpt-6-luna",claude:"claude-haiku-5-5"})[provider] ?? "test-model",
      options: {
        responsePath: "text",
        requestTemplate: '{"text":"{{text}}","target":"{{target}}"}',
      },
    };
    let request;
    const transport = async (r) => {
      request = r;
      return {
        text: wrong,
        candidates: [{ content: { parts: [{ text: wrong }] } }],
        choices: [{ message: { content: wrong } }],
        content: [{ type: "text", text: wrong }],
      };
    };
    await assert.rejects(
      translateText(original, "ja", settings, transport),
      /resultLanguage/,
    );
    if (provider !== "http") assert.match(JSON.stringify(request), /Japanese/);
  }
});
test("错误缓存不展示、不自动重复提交；手动翻译可恢复", async () => {
  const settings = {
    ...defaults,
    source: "zh-CN",
    target: "ja",
    enabled: true,
  };
  const key = translationKey(event, "ja", settings);
  const cached = {
    key,
    eventKey: "test",
    source: original,
    target: "ja",
    text: wrong,
    createdAt: 1,
  };
  assert.equal(
    findTranslation(event, "main", { settings, results: { [key]: cached } }),
    undefined,
  );
  let calls = 0,
    saved;
  const queue = createTranslationQueue({
    settings: () => settings,
    cached: () => cached,
    status: () => {},
    save: (r) => (saved = r),
    translate: async () => {
      calls++;
      return "毎日十一時間配信するのは確かです。";
    },
  });
  assert.equal(await queue.request(event, "ja"), undefined);
  assert.equal(await queue.request(event, "ja"), undefined);
  assert.equal(calls, 0);
  assert.ok(await queue.request(event, "ja", true));
  assert.equal(calls, 1);
  assert.ok(saved);
});
test("新错语种响应失败后不会因观察或播报再次自动提交", async () => {
  const settings = {
    ...defaults,
    source: "zh-CN",
    target: "ja",
    enabled: true,
  };
  let calls = 0,
    saves = 0;
  const queue = createTranslationQueue({
    settings: () => settings,
    cached: () => undefined,
    status: () => {},
    save: () => saves++,
    translate: async () => {
      calls++;
      throw Error("resultLanguage");
    },
  });
  await queue.request(event, "ja");
  await queue.request(event, "ja");
  assert.equal(calls, 1);
  assert.equal(saves, 0);
  await queue.request(event, "ja", true);
  assert.equal(calls, 2);
});

test("区分简繁中文并拒绝明确的其他外语句子", () => {
  assert.equal(
    translationResultIssue(
      "test source",
      "歡迎大家來到我們的直播間，謝謝觀看",
      "zh-CN",
    ),
    "resultLanguage",
  );
  assert.equal(
    translationResultIssue(
      "test source",
      "欢迎大家来到我们的直播间，谢谢观看",
      "zh-TW",
    ),
    "resultLanguage",
  );
  for (const target of ["en", "ja", "ko", "zh-CN", "zh-TW"])
    assert.equal(
      translationResultIssue(
        "欢迎大家来到今天的直播间",
        "Bonjour tout le monde, merci de regarder cette émission.",
        target,
      ),
      "resultLanguage",
    );
});
