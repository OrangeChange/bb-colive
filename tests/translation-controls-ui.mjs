import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const output = process.env.UI_TEST_OUTPUT ?? "artifacts/translation-controls";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1040, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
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
      if (
        command === "translation_request" &&
        args.request.provider === "deepl"
      )
        return ["en", "en-US", "ja", "ko"].map((lang) => ({
          lang,
          usable_as_source: true,
          usable_as_target: true,
          features:
            lang === "ja"
              ? { glossary: {}, style_rules: {}, formality: {} }
              : lang === "en"
                ? { glossary: {} }
                : {},
        }));
      return null;
    },
  };
});
await page.goto(
  `${process.env.UI_TEST_BASE_URL ?? "http://127.0.0.1:1438"}/tests/fixtures/danmakuTranslation.html`,
);
await page.getByRole("heading", { name: "事件翻译", exact: true }).waitFor();
assert.deepEqual(
  await page.getByRole("heading", { level: 2 }).allTextContents(),
  ["翻译设置", "显示与播报", "翻译服务", "测试翻译"],
);
assert.equal(await page.getByText("手动翻译", { exact: true }).count(), 0);
assert.equal(await page.getByRole("region",{name:"翻译设置",exact:true}).locator('[role="switch"]').first().getAttribute('aria-label'),'自动翻译');
const firstSetting=await page.getByRole('region',{name:'翻译设置',exact:true}).locator('h2 + div').innerText();
assert.match(firstSetting,/自动翻译/);
const patch = (values) =>
  page.evaluate(
    async (values) =>
      (
        await window.testModule("/src/translation/store.ts")
      ).setTranslationSettings(values),
    values,
  );
await page.getByRole("button", { name: "自动翻译范围", exact: true }).click();
await page.getByRole("menuitemcheckbox", { name: "礼物与大航海", exact: true }).click();
assert.equal(
  await page.evaluate(
    async () =>
      (
        await window.testModule("/src/translation/store.ts")
      ).useTranslation.getState().settings.autoEvents.paid,
  ),
  false,
);
await page.keyboard.press("Escape");
await patch({
  provider: "microsoft",
  source: "ja",
  target: "ko",
  options: { useGlossary: true },
});
await page
  .locator("details")
  .evaluateAll((els) => els.forEach((el) => (el.open = true)));
assert.equal(
  await page
    .getByRole("textbox", { name: "术语与称呼", exact: true })
    .isDisabled(),
  true,
);
await patch({ source: "en" });
assert.equal(
  await page
    .getByRole("textbox", { name: "术语与称呼", exact: true })
    .isEnabled(),
  true,
);
const serviceSection = page.getByRole("region", {
  name: "翻译服务",
  exact: true,
});
const testSection = page.getByRole("region", { name: "测试翻译", exact: true });
await serviceSection.getByLabel("API 密钥", { exact: true }).fill("test-key");
await serviceSection
  .getByRole("button", { name: "保存密钥", exact: true })
  .click();
await serviceSection.getByText("密钥已保存", { exact: true }).waitFor();
assert.equal(
  await testSection.getByText("密钥已保存", { exact: true }).count(),
  0,
);
await testSection
  .getByRole("button", { name: "测试翻译", exact: true })
  .click();
await testSection.getByRole("alert").waitFor();
assert.equal(await serviceSection.getByRole("alert").count(), 0);
await patch({
  provider: "youdao",
  source: "ja",
  target: "ko",
  options: { appId: "demo", domain: "game" },
});
assert.equal(
  await page
    .getByRole("combobox", { name: "翻译领域", exact: true })
    .isDisabled(),
  true,
);
await patch({ source: "zh-CN", target: "en" });
assert.equal(
  await page
    .getByRole("combobox", { name: "翻译领域", exact: true })
    .isEnabled(),
  true,
);
await patch({
  provider: "deepl",
  source: "en",
  target: "ko",
  endpoint: "https://api.deepl.com",
  options: {
    glossaryId: "example",
    styleId: "example",
    formality: "prefer_more",
  },
  prompt: "Keep it concise",
});
await page
  .locator("button:enabled")
  .filter({ hasText: "检查可用选项" })
  .waitFor();
assert.equal(
  await page
    .getByRole("textbox", { name: "术语表 ID", exact: true })
    .isDisabled(),
  true,
);
await patch({ target: "ja" });
assert.equal(
  await page
    .getByRole("textbox", { name: "术语表 ID", exact: true })
    .isEnabled(),
  true,
);
await patch({provider:'http',endpoint:'http://localhost:5097',options:{requestTemplate:'{}',responsePath:'text'}});
await page.locator('details').evaluateAll(els=>els.forEach(el=>el.open=false));
await serviceSection.getByRole('textbox',{name:'JSON 请求模板',exact:true}).fill('{"q":"{{text}}"}');
assert.equal(await serviceSection.getByRole('textbox',{name:'译文字段路径',exact:true}).isVisible(),true);
assert.equal(await page.evaluate(async()=>(await window.testModule('/src/translation/store.ts')).useTranslation.getState().settings.options.requestTemplate),'{"q":"{{text}}"}');
await patch({provider:'deepl',endpoint:'https://api.deepl.com',enabled:true});
await page.locator('details').evaluateAll(els=>els.forEach(el=>el.open=true));
for (const lang of ["zh-CN", "zh-Hant", "en", "ja"]) {
  await page.evaluate(
    async (lang) =>
      (await window.testModule("/src/i18n/index.ts")).setUiLanguage(lang),
    lang,
  );
  for (const width of [1040, 360]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const dark of [false, true]) {
      await page.evaluate(
        (dark) => document.documentElement.classList.toggle("dark", dark),
        dark,
      );
      await page.evaluate(async () => {
        const { useTranslation } = await window.testModule(
          "/src/translation/store.ts",
        );
        useTranslation.setState({
          limitedUntil: Date.now() + 45000,
          error: "quota",
        });
      });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: `${output}/controls-${lang}-${width}-${dark}.png`,
        fullPage: true,
      });
    }
  }
}
assert.deepEqual(errors, []);
console.log(
  "Translation controls: scope switches, advanced applicability, state and four-locale responsive layouts passed",
);
await browser.close();
