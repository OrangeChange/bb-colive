import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const output =
  process.env.UI_TEST_OUTPUT ?? "artifacts/translation-language-selection";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1040, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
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
  window.isTauri = true;
  window.__TAURI_INTERNALS__ = {
    invoke: async (command, args) => {
      if (command === "translation_request") {
        if (args.request.method === "GET")
          return [
            { code: "en", targets: ["zh-Hans", "zt"] },
            { code: "zh-Hans", targets: ["en"] },
            { code: "zt", targets: ["en"] },
          ];
        return { translatedText: "歡迎" };
      }
      return null;
    },
  };
});
await page.goto(
  `${process.env.UI_TEST_BASE_URL ?? "http://127.0.0.1:1438"}/tests/fixtures/danmakuTranslation.html`,
);
await page.getByRole("heading", { name: "事件翻译", exact: true }).waitFor();
const patch = (values) =>
  page.evaluate(
    async (values) =>
      (
        await window.testModule("/src/translation/store.ts")
      ).setTranslationSettings(values),
    values,
  );
const state = () =>
  page.evaluate(
    async () =>
      (
        await window.testModule("/src/translation/store.ts")
      ).useTranslation.getState().settings,
  );
async function options(name) {
  await page.getByRole("combobox", { name, exact: true }).click();
  const labels = await page.getByRole("option").allTextContents();
  await page.keyboard.press("Escape");
  return labels;
}
await patch({ provider: "mymemory", source: "auto", target: "en" });
assert.equal((await options("目标语言")).length, 5);
await page.getByRole("button", { name: "更多语言", exact: true }).click();
assert.equal((await options("目标语言")).length, 10);
await page.getByRole("button", { name: "收起更多语言", exact: true }).click();
assert.equal((await options("目标语言")).length, 5);
await patch({ provider: "caiyun", source: "ja", target: "en" });
assert.deepEqual(await options("目标语言"), ["简体中文", "繁體中文"]);
assert.equal((await state()).target, "en");
await patch({ provider: "google" });
assert.equal((await state()).target, "en");
assert.equal((await options("目标语言")).length, 5);
await patch({
  provider: "libretranslate",
  source: "en",
  target: "zh-TW",
  endpoint: "http://localhost:5098",
});
await page.waitForTimeout(500);
assert.deepEqual(await options("目标语言"), ["简体中文", "繁體中文"]);
await patch({ provider: "mymemory", source: "fr", target: "en" });
assert.equal((await options("来源语言")).length, 11);
for (const language of ["zh-CN", "zh-Hant", "en", "ja"]) {
  await page.evaluate(
    async (language) =>
      (await window.testModule("/src/i18n/index.ts")).setUiLanguage(language),
    language,
  );
  for (const width of [1040, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const dark of [false, true]) {
      await page.evaluate(
        (dark) => document.documentElement.classList.toggle("dark", dark),
        dark,
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: `${output}/${language}-${width}-${dark}.png`,
        fullPage: true,
      });
    }
  }
}
assert.deepEqual(errors, []);
console.log(
  "Language selectors: core/extended options, unsupported pairs, preserved selections, instance capabilities and four-language layouts passed",
);
await browser.close();
