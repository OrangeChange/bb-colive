import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultTemplate,
  parseTemplate,
} from "../src/voice/localizedTemplates.ts";
import { renderVoiceTemplate } from "../src/voice/voiceTemplates.ts";
import { MsgType } from "../src/protocol/types.ts";
const languages = ["zh-CN", "zh-TW", "en", "ja", "ko"];
const gift = {
  msgType: MsgType.Gift,
  user: { uname: "Alex" },
  gift: { name: "Heart", count: 2, totalRmb: 10 },
};
const guard = {
  msgType: MsgType.GuardBuy,
  user: { uname: "Alex" },
  guard: { level: 1, count: 1, unit: "月", priceRmb: 138 },
};
function render(key, e, lang, name = true) {
  return renderVoiceTemplate(defaultTemplate(lang, key), e, [], {}, name, lang)
    .text;
}
test("关闭姓名朗读时弹幕只读正文，不残留敬称和引导语", () => {
  for (const lang of languages)
    assert.equal(
      render(
        "danmu",
        { msgType: MsgType.Danmu, user: { uname: "Alex" }, text: "Hello" },
        lang,
        false,
      ),
      "Hello",
      lang,
    );
});
test("大航海没有陪伴天数时省略完整陪伴说明", () => {
  for (const lang of languages) {
    const text = render("guard", guard, lang);
    assert.doesNotMatch(text, /已陪伴|together|supporting|応援|응원/, lang);
    assert.ok(text.includes("Alex"));
  }
});
test("关闭姓名后付费与互动不残留姓名敬称和悬空连接词", () => {
  const events = {
    gift,
    blindBox: {
      ...gift,
      gift: { ...gift.gift, blindGiftName: "Box", blindHitPriceRmb: 5 },
    },
    guard,
    superChat: {
      msgType: MsgType.SuperChat,
      user: { uname: "Alex" },
      sc: { price: 8, message: "Hello" },
    },
    redPocket: {
      msgType: MsgType.RedPocketStart,
      user: { uname: "Alex" },
      lottery: { totalPrice: 8000 },
    },
    "interact:mutualFollow": {
      msgType: MsgType.Interact,
      interactKind: "mutualFollow",
      user: { uname: "Alex" },
    },
  };
  for (const lang of languages)
    for (const [key, e] of Object.entries(events)) {
      const text = render(key, e, lang, false);
      assert.doesNotMatch(
        text,
        /Alex|さん|님|Thanks\s+for\s*$|^\s*(?:for|and)\b/,
        `${lang}/${key}: ${text}`,
      );
      assert.ok(text.length);
    }
});
test("金额、单件数量和单月时长缺失时仍自然衔接", () => {
  for (const lang of languages) {
    const text = render(
      "gift",
      { ...gift, gift: { name: "Heart", count: 1 } },
      lang,
    );
    assert.doesNotMatch(text, /价值|價值|worth|金額は|상당의/, lang);
    assert.ok(text.includes("Heart"));
  }
  assert.match(render("gift", gift, "en"), /2 Heart/);
  assert.match(
    render("guard", { ...guard, guard: { ...guard.guard, count: 3 } }, "en"),
    /3 months Captain/,
  );
});
test("天选命名和英文红包、SC冠词正确", () => {
  assert.equal(
    defaultTemplate("zh-CN", "anchorLottery")
      .map((s) => (s.kind === "text" ? s.value : `{${s.field}}`))
      .join(""),
    "天选开始了，奖品是{giftName}",
  );
  assert.doesNotMatch(
    render(
      "superChat",
      {
        msgType: MsgType.SuperChat,
        user: { uname: "Alex" },
        sc: { price: 8, message: "Hi" },
      },
      "en",
    ),
    /a 8/,
  );
});
test("已存在的自定义模板保持原文，空字段只处理相邻的已知连接词", () => {
  assert.equal(
    renderVoiceTemplate(
      parseTemplate("特别感谢{username}，欢迎回来！{content}"),
      { msgType: MsgType.Danmu, user: { uname: "Alex" }, text: "Hi" },
      [],
      {},
      true,
    ).text,
    "特别感谢Alex，欢迎回来！Hi",
  );
});
import {normalizeVoiceSettings} from '../src/voice/voiceSettings.ts';
test('升级内置中文模板时保留自定义内容与已有译本',()=>{
 const old=parseTemplate('感谢{username}赠送{quantity}{giftName}，价值{amount}');
 const settings=normalizeVoiceSettings({templates:{gift:old,danmu:parseTemplate('{username}自定义：{content}')},localizedTemplates:{en:{gift:{source:old,segments:parseTemplate('My own {giftName}')}}}});
 assert.deepEqual(settings.templates.gift,defaultTemplate('zh-CN','gift'));
 assert.equal(settings.templates.danmu[1].value,'自定义：');
 assert.equal(settings.localizedTemplates.en.gift.segments[0].value,'My own ');
});

test("韩文开通时长与大航海等级保留词间空格",()=>{
 assert.match(render('guard',{...guard,guard:{...guard.guard,count:3}},'ko'),/3개월 함장/);
});
