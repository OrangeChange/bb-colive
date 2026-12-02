import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const language = process.env.UI_TEST_EVENT_LANGUAGE ?? "en",
  fieldMode = process.env.UI_TEST_FIELD_MODE ?? "translated";
const expectedGift =
  language === "ja"
    ? "親密な旅"
    : language === "zh-TW"
      ? "親密之旅"
      : "Friendship Journey";
const expectedAction =
  language === "ja" ? "贈った" : language === "zh-TW" ? "送出" : "Sent";
const output = process.env.UI_TEST_OUTPUT ?? "artifacts/event-translation";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
await page.addInitScript(() => {
  performance.setResourceTimingBufferSize(20000);
  window.testModule = (name) =>
    import(
      performance
        .getEntriesByType("resource")
        .map((r) => r.name)
        .filter((n) => n.includes(name))
        .at(-1) || name
    );
});
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
await page.goto(
  `${process.env.UI_TEST_BASE_URL ?? "http://127.0.0.1:1438"}/tests/fixtures/nativeLayoutRepair.html`,
);
await page.waitForFunction(() => window.setNativeLayoutCase);
const keys = [
  "normal-gift",
  "blind-gift",
  "guard",
  "honor",
  "entry",
  "lottery-start",
  "lottery-result",
  "pocket-start",
  "pocket-result",
  "block",
  "silent",
  "admin",
  "room-change",
  "live-start",
  "live-end",
  "warning",
  "cutoff",
];
await page.evaluate(
  async ({ keys, language, fieldMode }) => {
    const { useTranslation } = await window.testModule(
      "/src/translation/store.ts",
    );
    const { eventTranslationFields, fieldEvent } = await window.testModule(
      "/src/translation/eventFields.ts",
    );
    const { translationKey, translationEventKey } = await window.testModule(
      "/src/translation/model.ts",
    );
    const { getNativeEventSample } =
      await import("/tests/fixtures/nativeEventSamples.ts");
    const settings = {
        ...useTranslation.getState().settings,
        enabled: true,
        target: language,
        outputs: {
          main: { language, mode: fieldMode },
          review: { language, mode: fieldMode },
        },
      },
      results = {};
    const english = {
      亲密之旅: "Friendship Journey",
      好运柚叶: "Lucky Leaf",
      幸运盲盒: "Lucky Mystery Box",
      限定礼物: "Special Gift",
      关注主播: "Follow the streamer",
      小心心: "Little Heart",
      瓜子红包: "Coin Redpocket",
      固定标题: "Sample title",
      聊天: "Chatting",
      固定警告内容: "Sample warning",
      直播被切断: "Stream interrupted",
      "1小时": "1 hour",
    };
    const terms =
      language === "ja"
        ? {
            亲密之旅: "親密な旅",
            好运柚叶: "幸運の葉",
            幸运盲盒: "幸運のミステリーボックス",
            限定礼物: "限定ギフト",
            关注主播: "配信者をフォロー",
            小心心: "小さなハート",
            瓜子红包: "コイン Redpocket",
            固定标题: "サンプルタイトル",
            聊天: "雑談",
            固定警告内容: "サンプル警告",
            直播被切断: "配信の強制終了",
            "1小时": "1時間",
          }
        : language === "zh-TW"
          ? {
              亲密之旅: "親密之旅",
              好运柚叶: "好運柚葉",
              幸运盲盒: "幸運盲盒",
              限定礼物: "限定禮物",
              关注主播: "關注主播",
              小心心: "小心心",
              瓜子红包: "瓜子紅包",
              固定标题: "固定標題",
              聊天: "聊天",
              固定警告内容: "固定警告內容",
              直播被切断: "直播被切斷",
              "1小时": "1小時",
            }
          : english;
    for (const key of keys)
      for (const field of eventTranslationFields(getNativeEventSample(key))) {
        const e = fieldEvent(getNativeEventSample(key), field),
          id = translationKey(e, language, settings);
        results[id] = {
          key: id,
          eventKey: translationEventKey(e),
          target: language,
          source: field.text,
          text: terms[field.text] ?? "Sample translation",
          createdAt: 1,
        };
      }
    useTranslation.setState({ settings, results });
  },
  { keys, language, fieldMode },
);
for (const theme of ["default", "card", "bubble", "outline", "orange"])
  for (const narrow of [false, true])
    for (const dark of [false, true]) {
      await page.evaluate(
        ({ theme, narrow, dark, keys }) =>
          window.setNativeLayoutCase({
            theme,
            target: "live",
            width: narrow ? 260 : 420,
            baseSize: narrow ? 24 : 16,
            dark,
            baseSizeCase: true,
            timestamp: true,
            sampleKeys: keys,
          }),
        { theme, narrow, dark, keys },
      );
      await page.evaluate(() => document.fonts.ready);
      await page
        .getByText(
          fieldMode === "bilingual"
            ? "亲密之旅 / " + expectedGift
            : expectedGift,
          { exact: true },
        )
        .first()
        .waitFor();
      assert.ok(
        (await page.locator(".fixture-surface").innerText()).includes(
          expectedAction,
        ),
      );
      assert.ok(
        (await page.locator(".fixture-surface").innerText()).includes("好运来"),
      );
      assert.ok(
        (await page.locator(".fixture-surface").innerText()).includes(
          "老板大气！",
        ),
      );
      const fits = await page.locator(".fixture-surface").evaluate((area) => {
        const bounds = area.getBoundingClientRect();
        return [
          ...area.querySelectorAll(".gift-name,.lottery-name,.result-title"),
        ].every((node) => {
          const box = node.getBoundingClientRect();
          return box.left >= bounds.left - 1 && box.right <= bounds.right + 1;
        });
      });
      assert.ok(fits, `${theme} ${narrow} ${dark}`);
      assert.equal(
        await page.locator(".honor-milestone").first().innerText(),
        "1000",
      );
      await page.screenshot({
        path: `${output}/${theme}-${narrow ? "narrow" : "normal"}-${dark ? "dark" : "light"}.png`,
        clip: await page.locator(".fixture-surface").boundingBox(),
        animations: "disabled",
      });
    }
assert.deepEqual(errors, []);
console.log(
  "All event fields: five native themes, narrow/normal, light/dark passed",
);
await browser.close();
