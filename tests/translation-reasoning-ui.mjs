import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 15395 },
  optimizeDeps: {
    entries: ["tests/fixtures/danmakuTranslation.html"],
    include: ["react", "react-dom/client"],
  },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1040, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.isTauri = true;
    window.audit = { calls: [], keyWrites: 0 };
    window.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        if (command === "translation_key_status") return true;
        if (
          command === "translation_save_key" ||
          command === "translation_clear_key"
        ) {
          window.audit.keyWrites++;
          throw Error("Key writes prohibited");
        }
        if (command === "translation_request") {
          const r = args.request;
          window.audit.calls.push(r);
          if (r.method === "GET")
            return {
              data: [
                {
                  id: "router-alias",
                  reasoning: {
                    supported_efforts: ["high", "low"],
                    mandatory: true,
                  },
                },
              ],
            };
          return {
            usage: {
              prompt_tokens: 900,
              completion_tokens_details: { reasoning_tokens: 0 },
            },
            choices: [{ message: { content: "今日は休めますか？" } }],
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
  const goto = async () => {
    await page.goto(
      "http://127.0.0.1:15395/tests/fixtures/danmakuTranslation.html",
    );
    await page
      .getByRole("heading", { name: "事件翻译", exact: true })
      .waitFor();
  };
  const set = (patch) =>
    page.evaluate(
      async (patch) =>
        (await import("/src/translation/store.ts")).setTranslationSettings(
          patch,
        ),
      patch,
    );
  const testLabel = () =>
    page.evaluate(async () =>
      (await import("/src/i18n/index.ts")).uiText("translation.test"),
    );
  const generationCount = () =>
    page.evaluate(
      () => window.audit.calls.filter((r) => r.method === "POST").length,
    );
  await goto();
  await set({
    provider: "openai",
    endpoint: "https://openrouter.ai/api/v1",
    model: "router-alias",
    source: "zh-CN",
    target: "ja",
    options: { apiSource: "custom" },
  });
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "无法确定最低推理档" })
    .waitFor();
  await page
    .getByRole("button", { name: await testLabel(), exact: true })
    .click();
  await page
    .getByRole("alert")
    .filter({ hasText: "无法确定最低推理档" })
    .waitFor();
  assert.equal(await generationCount(), 0);
  await page.getByRole("button", { name: "获取模型", exact: true }).click();
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "最低推理档：low" })
    .waitFor();
  await page
    .getByRole("button", { name: await testLabel(), exact: true })
    .click();
  await page.waitForFunction(() =>
    window.audit.calls.some((r) => r.method === "POST"),
  );
  const routerSettings = await page.evaluate(() =>
    import("/src/translation/store.ts").then(
      (m) => m.useTranslation.getState().settings,
    ),
  );
  const routerRequest = await page.evaluate(() =>
    window.audit.calls.find((r) => r.method === "POST"),
  );
  assert.equal(routerRequest.body.model, "router-alias");
  assert.deepEqual(routerRequest.body.reasoning, { effort: "low" });
  await goto();
  await set(routerSettings);
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "最低推理档：low" })
    .waitFor();
  assert.equal(
    await page.evaluate(() => window.audit.calls.length),
    0,
    "Saved capabilities must not require generation or discovery on reopen",
  );
  await set({
    endpoint: "https://proxy.example/v1",
    model: "my-fast",
    options: { apiSource: "custom" },
  });
  const selector = page.getByRole("combobox", {
    name: "推理控制方式",
    exact: true,
  });
  assert.equal(
    await selector.getAttribute("aria-describedby"),
    "translation-reasoning-status",
  );
  await selector.click();
  await page
    .getByRole("option", { name: "百炼／硅基流动：关闭", exact: true })
    .click();
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "推理：关闭" })
    .waitFor();
  const saved = await page.evaluate(() =>
    import("/src/translation/store.ts").then(
      (m) => m.useTranslation.getState().settings,
    ),
  );
  await page
    .getByRole("button", { name: await testLabel(), exact: true })
    .click();
  await page.waitForFunction(() =>
    window.audit.calls.some((r) => r.method === "POST"),
  );
  const aliasRequest = await page.evaluate(() =>
    window.audit.calls.find((r) => r.method === "POST"),
  );
  assert.equal(aliasRequest.body.model, "my-fast");
  assert.equal(aliasRequest.body.enable_thinking, false);
  await set({ model: "another-alias" });
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "无法确定最低推理档" })
    .waitFor();
  await set({ model: "my-fast" });
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "推理：关闭" })
    .waitFor();
  await set({ endpoint: "https://other.example/v1" });
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "无法确定最低推理档" })
    .waitFor();
  await goto();
  await set(saved);
  await page
    .locator("#translation-reasoning-status")
    .filter({ hasText: "推理：关闭" })
    .waitFor();
  for (const locale of ["zh-CN", "zh-Hant", "en", "ja"]) {
    await page.evaluate(
      async (locale) =>
        (await import("/src/i18n/index.ts")).setUiLanguage(locale),
      locale,
    );
    for (const width of [1040, 360]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        ),
        false,
        `${locale}/${width}`,
      );
    }
  }
  assert.equal(await page.evaluate(() => window.audit.keyWrites), 0);
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      unknownBlocked: true,
      capabilityRestored: true,
      aliasPreserved: true,
      profileIsolation: true,
      locales: 4,
      paidCalls: 0,
      keyWrites: 0,
    }),
  );
} finally {
  await browser.close();
  await server.close();
}
