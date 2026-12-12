import test from "node:test";
import assert from "node:assert/strict";
import {
  eventTranslationFields,
  fieldEvent,
  projectEventFields,
  translateEventLabel,
  eventTranslationMarkerKey,
} from "../src/translation/eventFields.ts";
import {
  DEFAULT_TRANSLATION_SETTINGS,
  translationKey,
} from "../src/translation/model.ts";
import { MsgType } from "../src/protocol/eventTypeCodes.ts";
const event = {
  id: "gift",
  roomId: 1,
  ts: 1,
  msgType: MsgType.Gift,
  user: { uid: "1", uname: "橙子" },
  gift: { name: "小花", count: 3, blindGiftName: "盲盒", totalRmb: 30 },
};
test("事件字段独立翻译，不包含口令、用户名或事实数值", () => {
  const fields = eventTranslationFields({
    ...event,
    msgType: MsgType.AnchorLotStart,
    lottery: {
      awardName: "奖品",
      requireText: "关注主播",
      danmu: "原样发送",
      awardNum: 2,
    },
  });
  assert.ok(fields.some((field) => field.text === "奖品"));
  assert.ok(
    !fields.some((field) => field.text === "原样发送" || field.text === "橙子"),
  );
});
test("字段展示副本保留原始礼物、金额和用户名", () => {
  const settings = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    enabled: true,
    target: "en",
  };
  const results = {};
  for (const field of eventTranslationFields(event)) {
    const e = fieldEvent(event, field);
    const key = translationKey(e, "en", settings);
    results[key] = {
      key,
      eventKey: "field",
      target: "en",
      source: field.text,
      text: field.text === "小花" ? "Flower" : "Mystery box",
      createdAt: 1,
    };
  }
  const value = projectEventFields(event, { settings, results }, "main");
  assert.equal(value.gift.name, "小花 / Flower");
  assert.equal(value.gift.totalRmb, 30);
  assert.equal(value.user, event.user);
  assert.equal(event.gift.name, "小花");
});
test("本地事件词条与界面语言无关", () => {
  assert.equal(translateEventLabel("送出", "en"), "Sent");
  assert.equal(translateEventLabel("送出", "ja"), "贈った");
  assert.equal(translateEventLabel("舰长", "en"), "Captain");
});

test("礼物名称跨事件复用，未知事件不发送原始报文", () => {
  const field = eventTranslationFields(event)[0];
  assert.equal(
    translationKey(
      fieldEvent(event, field),
      "en",
      DEFAULT_TRANSLATION_SETTINGS,
    ),
    translationKey(
      fieldEvent({ ...event, id: "another", roomId: 2, ts: 99 }, field),
      "en",
      DEFAULT_TRANSLATION_SETTINGS,
    ),
  );
  assert.deepEqual(
    eventTranslationFields({
      ...event,
      msgType: MsgType.Unknown,
      raw: { private: "not for translation" },
    }),
    [],
  );
});
test("已知成就使用本地模板，未知成就保护名字和高亮标记", () => {
  assert.equal(
    eventTranslationFields({
      ...event,
      msgType: MsgType.GuardHonor,
      honor: {
        firstLine: "恭喜主播<%橙子%>",
        secondLine: "舰队规模突破<%1000%>",
      },
    }).length,
    0,
  );
  const e = {
    ...event,
    msgType: MsgType.GuardHonor,
    honor: { firstLine: "感谢<%橙子%>达成新纪录", secondLine: "" },
  };
  const field = eventTranslationFields(e)[0];
  assert.ok(fieldEvent(e, field).emotes["<%橙子%>"]);
  assert.equal(e.honor.firstLine, "感谢<%橙子%>达成新纪录");
});

test("全部目标语言均有本地事件词条", () => {
  for (const lang of [
    "zh-TW",
    "en",
    "ja",
    "ko",
    "es",
    "fr",
    "de",
    "ru",
    "pt",
  ]) {
    assert.ok(translateEventLabel("直播开始", lang));
    if (lang !== "zh-TW")
      assert.notEqual(translateEventLabel("送出", lang), "送出", lang);
  }
});

test("关闭自动翻译后，缓存名称不会自动翻译新事件", () => {
  const settings = { ...DEFAULT_TRANSLATION_SETTINGS, target: "en" };
  const results = {};
  const field = eventTranslationFields(event)[0],
    e = fieldEvent(event, field),
    key = translationKey(e, "en", settings);
  results[key] = {
    key,
    eventKey: "shared",
    source: field.text,
    target: "en",
    text: "Gift",
    createdAt: 1,
  };
  assert.equal(projectEventFields(event, { settings, results }, "main"), event);
  const marker = eventTranslationMarkerKey(event, "en", settings);
  results[marker] = {
    key: marker,
    eventKey: "event",
    source: "",
    target: "en",
    text: "",
    createdAt: 1,
  };
  assert.equal(
    projectEventFields(event, { settings, results }, "main").gift.name,
    "小花 / Gift",
  );
  assert.equal(
    projectEventFields({ ...event, id: "new" }, { settings, results }, "main")
      .gift.name,
    "小花",
  );
});

test("输出快照只携带当前事件用到的名称缓存", async () => {
  const { translationSnapshot } = await import("../src/translation/runtime.ts");
  const { useTranslation } = await import("../src/translation/store.ts");
  const settings = {
    ...DEFAULT_TRANSLATION_SETTINGS,
    target: "en",
    enabled: true,
  };
  const results = {};
  for (const e of [
    event,
    { ...event, id: "other", gift: { ...event.gift, name: "其他名称" } },
  ])
    for (const field of eventTranslationFields(e)) {
      const input = fieldEvent(e, field);
      const key = translationKey(input, "en", settings);
      results[key] = {
        key,
        eventKey: JSON.stringify([
          input.roomId,
          input.dedupe ?? input.id,
          input.ts,
          input.user?.uid,
        ]),
        source: field.text,
        target: "en",
        text: "Gift",
        createdAt: 1,
      };
    }
  useTranslation.setState({ settings, results });
  const snapshot = translationSnapshot([event]);
  assert.ok(
    Object.values(snapshot.results).some((result) => result.source === "小花"),
  );
  assert.ok(
    !Object.values(snapshot.results).some(
      (result) => result.source === "其他名称",
    ),
  );
});

test("系统时长在本地格式化，不发送时间事实", () => {
  const e = {
    ...event,
    msgType: MsgType.RoomBlock,
    roomBlock: { validPeriod: "1小时" },
  };
  assert.deepEqual(eventTranslationFields(e), []);
  assert.match(translateEventLabel("1小时", "en"), /^1/);
  assert.equal(translateEventLabel("1小时", "zh-CN"), "1小时");
});

test("行订阅跳过排队和无关结果，OBS 与行组件共享单条刷新和淘汰语义", async () => {
  const { eventTranslationSelector, useTranslation } = await import("../src/translation/store.ts");
  const { translationSnapshot } = await import("../src/translation/runtime.ts");
  const settings = { ...DEFAULT_TRANSLATION_SETTINGS, target:"en" };
  const select = eventTranslationSelector(event);
  const first = select({settings,results:{}});
  const unrelated = {other:{text:"other"}};
  assert.equal(select({settings,pending:3,results:unrelated}), first);
  const field = eventTranslationFields(event)[0];
  const shared = translationKey(fieldEvent(event,field),"en",settings);
  const manual = translationKey(fieldEvent(event,{...field,shared:false}),"en",settings);
  const marker = eventTranslationMarkerKey(event,"en",settings);
  const results = {...unrelated,[shared]:{source:"小花",text:"Flower",target:"en"},[manual]:{source:"小花",text:"Rose",target:"en"},[marker]:{text:""}};
  useTranslation.setState({settings,results});
  const row = select(useTranslation.getState());
  assert.deepEqual(translationSnapshot([event]).results, row.results);
  assert.equal(row.results.other, undefined);
  assert.equal(projectEventFields(event,row,"main").gift.name,"小花 / Rose");
  const { [manual]: removed, ...rest } = results;
  assert.equal(projectEventFields(event,select({settings,results:rest}),"main").gift.name,"小花 / Flower");
});

test("固定事件术语沿用审核过的四语规范", async () => {
  const en = (await import("../src/i18n/en.json", { with: { type: "json" } }))
    .default;
  const ja = (await import("../src/i18n/ja.json", { with: { type: "json" } }))
    .default;
  const tw = (
    await import("../src/i18n/zh-Hant.json", { with: { type: "json" } })
  ).default;
  for (const [source, key] of [
    ["总督", "theme.BLIVECHAT_CAPABILITY.identityLabels.governor"],
    ["主播", "theme.BLIVECHAT_CAPABILITY.identityLabels.anchor"],
    ["天选福袋", "laplacePreview.LaplacePreview.lottery"],
    ["红包", "laplacePreview.LaplacePreview.redEnvelope"],
    ["直播间被切断", "laplacePreview.SIMULATION_TYPES12"],
    ["直播间被警告", "laplacePreview.SIMULATION_TYPES11"],
  ])
    for (const [language, locale] of [
      ["en", en],
      ["ja", ja],
      ["zh-TW", tw],
    ])
      assert.equal(
        translateEventLabel(source, language),
        locale[key],
        `${source}: ${language}`,
      );
});

test("动态字段保留用途，名称与条件的缓存不会混用", () => {
  const gift = fieldEvent(event, {
    path: "gift.name",
    text: "总督",
    shared: true,
  });
  const rules = fieldEvent(
    { ...event, msgType: MsgType.AnchorLotStart },
    { path: "lottery.requireText", text: "总督" },
  );
  assert.equal(gift.translationContext, "gift-name");
  assert.equal(rules.translationContext, "participation");
  assert.notEqual(
    translationKey(gift, "en", DEFAULT_TRANSLATION_SETTINGS),
    translationKey(rules, "en", DEFAULT_TRANSLATION_SETTINGS),
  );
  assert.equal(
    fieldEvent(event, {
      path: "gift.blindGiftName",
      text: "测试盲盒",
      shared: true,
    }).translationContext,
    "blind-box-name",
  );
  assert.equal(
    fieldEvent(
      { ...event, msgType: MsgType.Warning },
      { path: "text", text: "原因" },
    ).translationContext,
    "system-reason",
  );
});

test("房间信息回退文案使用系统标题语境，不误当成审核原因", () => {
  const input = fieldEvent(
    { ...event, msgType: MsgType.RoomChange },
    { path: "text", text: "直播间信息变化" },
  );
  assert.equal(input.translationContext, "system-title");
});

test("系统固定信息在房间更新与禁言范围中也使用本地词条", async () => {
  const { getSystemMessage } =
    await import("../src/components/systemReminder.ts");
  const copy = (text) => translateEventLabel(text, "en");
  assert.equal(
    getSystemMessage(
      { ...event, msgType: MsgType.RoomChange, text: "直播间信息已更新" },
      copy,
    ).title,
    "Room information updated",
  );
  assert.match(
    getSystemMessage(
      {
        ...event,
        msgType: MsgType.RoomSilent,
        text: "主播开启了禁言\n范围：全体用户",
      },
      copy,
    ).detail,
    /Everyone/,
  );
  const fields = eventTranslationFields({
    ...event,
    msgType: MsgType.RoomSilent,
    text: "主播开启了禁言\n范围：粉丝牌至少5级",
  });
  assert.ok(fields.some((field) => field.path === "$system.scope"));
  assert.equal(
    fieldEvent(
      event,
      fields.find((field) => field.path === "$system.scope"),
    ).translationContext,
    "system-scope",
  );
});
