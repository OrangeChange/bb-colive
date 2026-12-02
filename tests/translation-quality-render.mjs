import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const output = process.env.UI_TEST_OUTPUT ?? "artifacts/translation-quality";
const results = JSON.parse(await readFile(output + "/results.json", "utf8"));
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 650, height: 1000 } });
await page.addInitScript(() => performance.setResourceTimingBufferSize(20000));
await page.goto(
  `${process.env.UI_TEST_BASE_URL ?? "http://127.0.0.1:1438"}/tests/fixtures/nativeLayoutRepair.html`,
);
await page.waitForFunction(() => window.setNativeLayoutCase);
for (const target of ["zh-CN", "zh-TW", "en", "ja", "ko"])
  for (const narrow of [false, true]) {
    const width = narrow ? 260 : 420,
      baseSize = narrow ? 24 : 16;
    await page.setViewportSize({ width: width + 40, height: 1000 });
    await page.evaluate(
      async ({ target, width, baseSize, results }) => {
        const samples = await import("/tests/fixtures/nativeEventSamples.ts");
        const moduleUrl = (name) =>
          performance
            .getEntriesByType("resource")
            .map((r) => r.name)
            .filter((n) => n.includes(name))
            .at(-1);
        const { useTranslation } = await import(
          moduleUrl("/src/translation/store.ts")
        );
        const { translationKey, translationEventKey } = await import(
          moduleUrl("/src/translation/model.ts")
        );
        const { eventTranslationFields, fieldEvent, translateEventLabel } =
          await import(moduleUrl("/src/translation/eventFields.ts"));
        const get = (id) =>
          results.find((r) => r.id === id && r.target === "en").text;
        const keys = [
          "text",
          "sc",
          "normal-gift",
          "guard",
          "honor",
          "lottery-start",
          "pocket-start",
          "warning",
        ];
        for (const key of keys) {
          const sample = samples.nativeEventSamples.find((s) => s.key === key);
          const event = (sample.event = {
            ...sample.event,
            id: "quality-" + key,
            ts: 1,
          });
          if (key === "text") {
            event.text = get("mixed");
            event.emoticon = undefined;
            event.emotes = {
              "[笑]": {
                url: "/media/style-preview-small-emote.png",
                width: 20,
                height: 20,
              },
            };
          }
          if (key === "sc") event.sc = { ...event.sc, message: get("short") };
          if (key === "normal-gift")
            event.gift = {
              ...event.gift,
              name: get("gift"),
              icon: "/media/native-static/asset-053.png",
              webp: "/media/native-static/asset-054.webp",
            };
          if (key === "lottery-start")
            event.lottery = {
              ...event.lottery,
              awardName: get("gift"),
              requireText: get("requirements"),
              danmu: "一起听音乐",
            };
          if (key === "pocket-start")
            event.lottery = {
              ...event.lottery,
              awards: [{ name: get("gift"), count: 1, id: 1 }],
            };
          if (key === "warning") event.text = get("system");
        }
        const settings = {
          ...useTranslation.getState().settings,
          enabled: true,
          source: "zh-CN",
          target,
          outputs: { main: { mode: "translated" } },
        };
        const translated = {};
        for (const key of keys) {
          const event = samples.getNativeEventSample(key);
          const fields =
            event.msgType === 0 || event.msgType === 2
              ? [event]
              : eventTranslationFields(event).map((f) => fieldEvent(event, f));
          for (const input of fields) {
            const text = input.msgType === 2 ? input.sc.message : input.text;
            const result =
              target === "zh-CN"
                ? { translated: text }
                : (results.find(
                    (r) =>
                      r.source === "zh-CN" &&
                      r.target === target &&
                      r.text === text,
                  ) ??
                  (translateEventLabel(text, target) !== text
                    ? { translated: translateEventLabel(text, target) }
                    : undefined));
            if (!result) continue;
            const id = translationKey(input, target, settings);
            translated[id] = {
              key: id,
              eventKey: translationEventKey(input),
              source: text,
              target,
              text: result.translated,
              createdAt: Date.now(),
            };
          }
        }
        useTranslation.setState({ settings, results: translated });
        window.setNativeLayoutCase({
          theme: "default",
          target: "live",
          width,
          baseSize,
          baseSizeCase: true,
          dark: false,
          avatar: true,
          sampleKeys: keys,
        });
        document.querySelector("nav").style.display = "none";
      },
      { target, width, baseSize, results },
    );
    await page.waitForTimeout(100);
    const surface = page.locator(".fixture-surface");
    assert.ok(
      (await surface.innerText()).includes(
        target === "zh-CN"
          ? "夏日音乐礼盒"
          : results.find((r) => r.id === "gift" && r.target === target)
              .translated,
      ),
    );
    const overflow = await surface.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    assert.equal(overflow, false, `${target} ${width}`);
    await surface.screenshot({
      path: `${output}/events-${target}-${width}-${baseSize}.png`,
    });
  }
await browser.close();
console.log(
  "Five-language real sample translations fit 420px/16px and 260px/24px native events",
);
