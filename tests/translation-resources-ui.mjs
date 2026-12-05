import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.addInitScript(() => {
  performance.setResourceTimingBufferSize(20000);
  window.testModule = name => import(performance.getEntriesByType("resource").map(r => r.name).filter(n => n.includes(name)).at(-1) || name);
});
try {
  await page.goto("http://127.0.0.1:1438/tests/fixtures/danmakuTranslation.html");
  await page.evaluate(async () => {
    const { mockIPC } = await import("/node_modules/@tauri-apps/api/mocks.js");
    window.openedResources = [];
    mockIPC((command, args) => { if (command === "plugin:opener|open_url") window.openedResources.push(args.url); return null; }, { shouldMockEvents: true });
  });
  for (const language of ["zh-CN", "zh-Hant", "en", "ja"])
    for (const width of [1040, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(async language => {
        const i18n = await window.testModule("/src/i18n/index.ts");
        i18n.setUiLanguage(language);
        document.documentElement.lang = language;
      }, language);
      for (const [provider, endpoint, count] of [["mymemory", "", 2], ["deepl", "", 3], ["libretranslate", "http://localhost:5000", 1], ["libretranslate", "https://libretranslate.com", 2], ["openai", "", 3], ["openai", "https://custom.example/v1", 0], ["http", "", 0]]) {
        await page.evaluate(async ({ provider, endpoint }) => {
          const { setTranslationSettings } = await window.testModule("/src/translation/store.ts");
          setTranslationSettings({ provider, endpoint });
        }, { provider, endpoint });
        const name = await page.evaluate(async () => (await window.testModule("/src/i18n/index.ts")).uiText("translation.apiResources"));
        const group = page.getByRole("group", { name, exact: true });
        if (!count) { assert.equal(await group.count(), 0); continue; }
        await group.waitFor();
        assert.equal(await group.locator("button").count(), count);
        await group.locator("button").last().click();
        assert.ok((await page.evaluate(() => window.openedResources.at(-1))).startsWith("https://"));
        assert.equal(await group.evaluate(e => e.scrollWidth > e.clientWidth + 1), false, `${language} ${width} ${provider}`);
      }
    }
  console.log("API resource buttons, opener targets and four-language wrapping passed");
} finally { await browser.close(); }
