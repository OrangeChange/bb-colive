import { createServer } from "vite";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const server = await createServer({
  optimizeDeps: {
    entries: ["tests/fixtures/danmakuTranslation.html"],
    include: ["react", "react-dom/client"],
    noDiscovery: false,
  },
  server: { host: "127.0.0.1", port: 15389 },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.setDefaultTimeout(15000);
await page.addInitScript(() => {
  window.isTauri = true;
  window.keyReads = 0;
  window.failKeyRead = false;
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      if (cmd === "translation_key_status") return true;
      if (cmd === "translation_read_key") {
        window.keyReads++;
        if (window.failKeyRead) throw "credentials";
        return "fixture-saved-secret";
      }
      if (cmd === "translation_save_key")
        throw Error("Credential writes are forbidden");
      if (cmd === "translation_request") {
        if (args.request.method !== "GET")
          throw Error("Generation requests are forbidden");
        return {
          models: [
            {
              name: "models/gemini-3.5-flash-lite",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-3.8-flash",
              supportedGenerationMethods: ["generateContent"],
            },
            { name: "models/genie-4" },
          ],
        };
      }
      return null;
    },
  };
});
try {
  await page.goto(
    "http://127.0.0.1:15389/tests/fixtures/danmakuTranslation.html",
    { waitUntil: "domcontentloaded", timeout: 45000 },
  );
  await page.getByRole("heading", { name: "事件翻译", exact: true }).waitFor();
  await page.evaluate(async () => {
    const { setTranslationSettings } =
      await import("/src/translation/store.ts");
    setTranslationSettings({
      provider: "gemini",
      endpoint: "",
      model: "gemini-3.5-flash-lite",
      options: {},
    });
  });
  await page.getByRole("button", { name: "获取模型", exact: true }).click();
  await page.getByRole("button", { name: "刷新列表", exact: true }).waitFor();
  const input = page.locator("#translation-model");
  await input.click();
  await page.waitForFunction(
    () => document.querySelectorAll("[cmdk-item]").length === 2,
  );
  assert.equal(await input.inputValue(), "gemini-3.5-flash-lite");
  assert.equal(await page.locator("[cmdk-item][data-checked=true]").count(), 1);
  await input.fill("3.8");
  assert.equal(await page.locator("[cmdk-item]").count(), 1);
  await input.press("Enter");
  assert.equal(await input.inputValue(), "gemini-3.8-flash");
  await input.click();
  await page.waitForFunction(
    () => document.querySelectorAll("[cmdk-item]").length === 2,
  );
  await input.press("Escape");
  assert.equal(await input.getAttribute("aria-expanded"), "false");
  assert.equal(await input.inputValue(), "gemini-3.8-flash");
  await input.fill("manual-private-model");
  await input.press("Tab");
  assert.equal(await input.inputValue(), "manual-private-model");
  await input.click();
  await page.waitForFunction(
    () => document.querySelectorAll("[cmdk-item]").length === 2,
  );
  await input.press("Escape");
  await input.press("ArrowDown");
  await page.waitForFunction(
    () => document.querySelectorAll("[cmdk-item]").length === 2,
  );
  await input.press("Escape");
  const key = page.locator("#translation-key");
  assert.equal(await key.inputValue(), "••••••••");
  assert.equal(await page.evaluate(() => window.keyReads), 0);
  await page.getByRole("button", { name: "显示密钥", exact: true }).click();
  await page.getByRole("button", { name: "隐藏密钥", exact: true }).waitFor();
  assert.equal(await key.getAttribute("type"), "text");
  assert.equal(await key.inputValue(), "fixture-saved-secret");
  await page.getByRole("button", { name: "隐藏密钥", exact: true }).click();
  assert.equal(await key.getAttribute("type"), "password");
  assert.equal(await key.inputValue(), "••••••••");
  await page.evaluate(() => (window.failKeyRead = true));
  await page.getByRole("button", { name: "显示密钥", exact: true }).click();
  await page
    .getByText("无法读取已保存的密钥，请重试。", { exact: true })
    .waitFor();
  assert.equal(await key.inputValue(), "••••••••");
  await page.getByRole("button", { name: "更换密钥", exact: true }).click();
  await key.fill("draft-only");
  const reads = await page.evaluate(() => window.keyReads);
  await page.getByRole("button", { name: "显示密钥", exact: true }).click();
  assert.equal(await key.getAttribute("type"), "text");
  assert.equal(await page.evaluate(() => window.keyReads), reads);
  await page.getByRole("button", { name: "取消更换", exact: true }).click();
  assert.equal(await key.inputValue(), "••••••••");
  assert.equal(await key.getAttribute("type"), "password");
  console.log(
    "Saved key mask, reveal, hide, failed read, draft visibility and cancel passed without credential writes",
  );
  console.log(
    "Open all, current selection, input filtering, choose, reopen, Escape, manual input and keyboard open passed",
  );
} finally {
  await browser.close();
  await server.close();
}
