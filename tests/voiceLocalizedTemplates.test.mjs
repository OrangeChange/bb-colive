import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_VOICE_TEMPLATES,
  DEFAULT_INTERACT_VOICE_TEMPLATES,
  DEFAULT_RED_POCKET_RESULT_TEMPLATE,
  DEFAULT_ANCHOR_LOTTERY_RESULT_TEMPLATE,
} from "../src/voice/voiceTypes.ts";
import {
  resolveTemplate,
  defaultTemplate,
  templateKeyForEvent,
  decodeGeneratedTemplate,
  encodeTemplate,
} from "../src/voice/localizedTemplates.ts";
import { MsgType } from "../src/protocol/types.ts";
const settings = {
  templates: structuredClone(DEFAULT_VOICE_TEMPLATES),
  interactTemplates: DEFAULT_INTERACT_VOICE_TEMPLATES,
  redPocketResultTemplate: DEFAULT_RED_POCKET_RESULT_TEMPLATE,
  anchorLotteryResultTemplate: DEFAULT_ANCHOR_LOTTERY_RESULT_TEMPLATE,
  localizedTemplates: {},
};
test("five language defaults retain the fields and event category", () => {
  for (const language of ["zh-CN", "zh-TW", "en", "ja", "ko"])
    for (const key of [
      "danmu",
      "gift",
      "blindBox",
      "superChat",
      "guard",
      "redPocket",
      "anchorLottery",
      "system",
      "interact:follow",
      "redPocket:result",
    ]) {
      assert.equal(resolveTemplate(settings, language, key).status, "ready");
      assert.ok(defaultTemplate(language, key).length);
    }
  assert.equal(
    templateKeyForEvent({
      msgType: MsgType.Gift,
      gift: { blindGiftName: "box" },
    }),
    "blindBox",
  );
});
test("custom original requires an associated version; edits mark it stale without losing it", () => {
  const s = structuredClone(settings);
  s.templates.danmu = [
    { kind: "text", value: "欢迎" },
    { kind: "field", field: "username" },
  ];
  assert.equal(resolveTemplate(s, "en", "danmu").status, "missing");
  s.localizedTemplates.en = {
    danmu: {
      source: structuredClone(s.templates.danmu),
      segments: [
        { kind: "text", value: "Welcome " },
        { kind: "field", field: "username" },
      ],
    },
  };
  assert.equal(resolveTemplate(s, "en", "danmu").status, "ready");
  s.templates.danmu[0].value = "你好";
  assert.equal(resolveTemplate(s, "en", "danmu").status, "stale");
  assert.equal(resolveTemplate(s, "en", "danmu").segments[0].value, "Welcome ");
});
test("whole-template generation permits reorder but rejects lost, repeated and unknown placeholders", () => {
  const t = settings.templates.danmu;
  const { text, tokens } = encodeTemplate(t);
  assert.ok(text.includes(tokens[0]));
  assert.deepEqual(
    decodeGeneratedTemplate(`${tokens[1]} says ${tokens[0]}`, t)
      .filter((x) => x.kind === "field")
      .map((x) => x.field),
    ["content", "username"],
  );
  for (const v of [tokens[0], text + tokens[0], text + " __FIELD_99__"])
    assert.throws(() => decodeGeneratedTemplate(v, t));
});
import { renderVoiceEventTemplate } from "../src/voice/voiceTemplates.ts";
import { usernamePinyin } from "../src/voice/voicePronunciation.ts";
import { generateVoiceTemplate } from "../src/voice/generateVoiceTemplate.ts";
import { DEFAULT_TRANSLATION_SETTINGS } from "../src/translation/model.ts";
test("translated events retain dedicated templates, units and untouched usernames", () => {
  const s = {
    ...settings,
    pronunciationRules: [],
    userNicknames: {},
    speakUsername: true,
  };
  const event = {
    msgType: MsgType.Gift,
    user: { uname: "小明" },
    gift: { name: "Little Heart", count: 2, totalRmb: 10 },
    voiceLanguage: "en",
  };
  const text = renderVoiceEventTemplate(event, s).text;
  assert.equal(text, "Thanks to 小明 for sending 2 Little Heart, worth 10 CNY");
  assert.equal(text.includes("says"), false);
  for (const language of ["en", "ja", "ko"]) {
    const rendered = renderVoiceEventTemplate(
      {
        msgType: MsgType.GuardBuy,
        user: { uname: "Alex" },
        guard: { level: 1, count: 3, unit: "月", priceRmb: 414 },
        text: "陪伴主播的第123天",
        voiceLanguage: language,
      },
      s,
    ).text;
    assert.equal(/元|舰长|个月|天/u.test(rendered), false, rendered);
    assert.ok(rendered.includes("123"));
  }
  assert.equal(
    renderVoiceEventTemplate({ ...event, voiceLanguage: "zh-TW" }, s).text,
    "感謝小明贈送兩個Little Heart，價值10元",
  );
});
test("pinyin applies only to the corrected name, never the body", () => {
  assert.equal(usernamePinyin("Orange小橙2"), "Orange xiao cheng 2");
  const e = {
    msgType: MsgType.Danmu,
    user: { uid: "1", uname: "原名" },
    text: "中文正文",
    voiceLanguage: "en",
  };
  const s = {
    ...settings,
    pronunciationRules: [
      { id: "x", source: "橙", replacement: "小明", enabled: true },
    ],
    userNicknames: { 1: "Orange橙2" },
    speakUsername: true,
    usernameReading: "pinyin",
  };
  assert.equal(
    renderVoiceEventTemplate(e, s).text,
    "Orange xiao ming 2 says: 中文正文",
  );
});
test("template generation protects fields through provider transport and rejects malformed results", async () => {
  const source = settings.templates.danmu;
  let request;
  const transport = async (r) => {
    request = r;
    return {
      responseStatus: 200,
      responseData: { translatedText: "__KEEP_1__ says __KEEP_0__" },
    };
  };
  const result = await generateVoiceTemplate(
    source,
    "en",
    DEFAULT_TRANSLATION_SETTINGS,
    transport,
  );
  assert.equal(result[0].field, "content");
  assert.equal(JSON.stringify(request).includes("小明"), false);
  await assert.rejects(
    generateVoiceTemplate(
      source,
      "en",
      DEFAULT_TRANSLATION_SETTINGS,
      async () => ({
        responseStatus: 200,
        responseData: { translatedText: "__KEEP_0__" },
      }),
    ),
    /tokens/,
  );
});
