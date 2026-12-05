import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
import { mkdir } from "node:fs/promises";
const output = process.env.UI_TEST_OUTPUT ?? "artifacts/translation-models";
const server = await createServer({
  server: { host: "127.0.0.1", port: 15386 },
  optimizeDeps: { include: ["react", "react-dom/client"], noDiscovery: false },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1040, height: 1000 } });
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.addInitScript(() => {
  window.isTauri = true;
  window.audit = {
    saved: { gemini: true },
    calls: [],
    failSave: false,
    failList: false,
  };
  window.__TAURI_INTERNALS__ = {
    invoke: async (command, args) => {
      const a = window.audit;
      if (command === "translation_key_status") return !!a.saved[args.provider];
      if (command === "translation_save_key") {
        if (a.failSave) throw "storage";
        a.saved[args.provider] = !!args.key.trim();
        return null;
      }
      if (command === "translation_request") {
        const r = args.request;
        a.calls.push(r);
        if (r.method !== "GET" || !new URL(r.url).pathname.endsWith("/models"))
          throw Error("Generation request prohibited");
        if (a.failList) throw "credentials";
        if (r.provider === "gemini")
          return {
            models: [
              {
                name: "models/alternate-gemini",
                displayName: "Alternate Gemini",
                supportedGenerationMethods: ["generateContent"],
              },
            ],
          };
        return {
          data: [
            {
              id: `alternate-${r.provider}`,
              display_name: `Alternate ${r.provider}`,
            },
          ],
          has_more: false,
        };
      }
      return null;
    },
  };
});
await page.route("**/*", (route) =>
  new URL(route.request().url()).hostname === "127.0.0.1"
    ? route.continue()
    : route.abort(),
);
const label = async (key) =>
  page.evaluate(
    async (key) =>
      (await import("/src/i18n/index.ts")).uiText(`translation.${key}`),
    key,
  );
const set = async (patch) =>
  page.evaluate(
    async (patch) =>
      (await import("/src/translation/store.ts")).setTranslationSettings(patch),
    patch,
  );
try {
  await page.goto(
    `http://127.0.0.1:15386/tests/fixtures/danmakuTranslation.html`,
  );
  await page.getByRole("heading", { name: "事件翻译", exact: true }).waitFor();
  for (const [provider, model] of [
    ["openai", "gpt-6-luna"],
    ["gemini", "gemini-3.5-flash-lite"],
    ["claude", "claude-haiku-5-5"],
  ]) {
    await set({ provider, endpoint: "", model: "", options: {} });
    const input = page.locator("#translation-model");
    await page.waitForFunction(
      (model) => document.querySelector("#translation-model")?.value === model,
      model,
    );
    await page.getByRole("button", { name: "获取模型", exact: true }).click();
    await page.getByRole("button", { name: "刷新列表", exact: true }).waitFor();
    await input.fill("alternate");
    await input.press("ArrowDown");
    await input.press("Enter");
    assert.equal(await input.inputValue(), `alternate-${provider}`);
    await input.fill("my-manual-model");
    await input.press("Tab");
    assert.equal(await input.inputValue(), "my-manual-model");
  }
  console.log(
    "Three protocols: defaults, model list selection, keyboard and manual entry passed",
  );
  await page.locator("details").evaluateAll(nodes => nodes.forEach(node => node.open = true));
  await page
    .getByRole("combobox", { name: "服务地址类型", exact: true })
    .click();
  await page.getByRole("option", { name: "自定义地址", exact: true }).click();
  await page
    .getByRole("textbox", { name: "服务地址", exact: true })
    .fill("https://custom.example/v1");
  assert.equal(
    await page.locator("#translation-model").inputValue(),
    "my-manual-model",
  );
  await page.getByRole("button", { name: "获取模型", exact: true }).click();
  await page.getByRole("button", { name: "刷新列表", exact: true }).waitFor();
  assert.ok(
    (await page.evaluate(() => window.audit.calls))
      .at(-1)
      .url.startsWith("https://custom.example/v1/models"),
  );
  await page.evaluate(() => (window.audit.failList = true));
  await page.getByRole("button", { name: "刷新列表", exact: true }).click();
  await page
    .getByText("无法读取模型列表，请检查已保存的密钥及访问权限。", {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page.locator("#translation-model").inputValue(),
    "my-manual-model",
  );
  console.log(
    "Custom address and list failure preserve the manually entered model",
  );
  const keyInput = page.locator("#translation-key");
  await page.waitForFunction(
    () => !document.querySelector("#translation-key")?.readOnly,
  );
  await keyInput.fill("local-test-key");
  await page
    .getByRole("button", { name: await label("saveKey"), exact: true })
    .click();
  await page.getByRole("button", { name: "更换密钥", exact: true }).waitFor();
  assert.equal(await keyInput.inputValue(), "••••••••");
  assert.equal(await keyInput.getAttribute("placeholder"), "已保存密钥");
  await page.getByRole("button", { name: "更换密钥", exact: true }).click();
  await keyInput.fill("replacement");
  await page.getByRole("button", { name: "取消更换", exact: true }).click();
  assert.equal(await keyInput.inputValue(), "••••••••");
  assert.equal(await keyInput.getAttribute("readonly"), "");
  await page.getByRole("button", { name: "更换密钥", exact: true }).click();
  await keyInput.fill("keep-on-failure");
  await page.evaluate(() => (window.audit.failSave = true));
  await page
    .getByRole("button", { name: await label("saveKey"), exact: true })
    .click();
  await page
    .getByText("密钥操作失败，输入内容已保留，请重试。", { exact: true })
    .waitFor();
  assert.equal(await keyInput.inputValue(), "keep-on-failure");
  assert.equal(await page.evaluate(() => window.audit.saved.claude), true);
  await page.getByRole("button", { name: "取消更换", exact: true }).click();
  await page.evaluate(() => (window.audit.failSave = false));
  await set({ provider: "mymemory" });
  await set({ provider: "claude" });
  await page.getByRole("button", { name: "更换密钥", exact: true }).waitFor();
  await page
    .getByRole("button", { name: await label("clearKey"), exact: true })
    .click();
  await page.getByText("尚未保存密钥", { exact: true }).waitFor();
  console.log(
    "Key save, replace, cancel, failure retention, reopening and clear passed",
  );
  await mkdir(output, { recursive: true });
  for (const locale of ["zh-CN", "zh-Hant", "en", "ja"])
    for (const width of [1040, 360]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(
        async (locale) =>
          (await import("/src/i18n/index.ts")).setUiLanguage(locale),
        locale,
      );
      await page
        .getByRole("button", { name: await label("getModels"), exact: true })
        .waitFor();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      );
      assert.equal(overflow, false, `${locale} ${width} horizontal overflow`);
      await page.screenshot({
        path: `${output}/${locale}-${width}.png`,
        fullPage: true,
      });
    }
  assert.deepEqual(errors, []);
  assert.ok(
    (await page.evaluate(() => window.audit.calls)).every(
      (r) => r.method === "GET",
    ),
  );
  console.log(
    "Four languages and two widths passed; no paid translation or user data accessed",
  );
} finally {
  await browser.close();
  await server.close();
}
