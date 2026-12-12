import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
const server = await createServer({
  server: { host: "127.0.0.1", port: 15424 },
  logLevel: "error",
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
const failures = [];
const run = async (name, fn) => {
  try {
    await fn();
    console.log("PASS", name);
  } catch (e) {
    failures.push(e);
    console.error("FAIL", name, e.message);
  }
};
try {
  await run("现场连续追加保持跟随，手动阅读保留锚点", async () => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    p.setDefaultTimeout(20000);
    p.setDefaultNavigationTimeout(90000);
    await p.goto(
      "http://127.0.0.1:15424/tests/fixtures/nativeEventIntegration.html",
      { waitUntil: "domcontentloaded" },
    );
    await p.getByText("现场列表", { exact: true }).click();
    const list = p.locator(".scene-live-list");
    await list.waitFor();
    await p.waitForTimeout(700);
    const latest = p.getByRole("button", { name: "回到最新消息", exact: true });
    if (await latest.isVisible()) await latest.click();
    const append = () =>
      p.evaluate(
        () =>
          new Promise((resolve) => {
            const button = [...document.querySelectorAll("button")].find(
              (e) => e.textContent === "追加十条",
            );
            let n = 0;
            const timer = setInterval(() => {
              button.click();
              if (++n === 30) {
                clearInterval(timer);
                resolve();
              }
            }, 50);
          }),
      );
    await list.evaluate(node => {
      const seen = new Set([...node.querySelectorAll("[data-event-id]")].map(row => row.dataset.eventId));
      window.repeatedMounts = [];
      window.watchRows = new MutationObserver(records => {
        for (const record of records) for (const row of record.addedNodes) {
          const id = row.dataset?.eventId;
          if (!id) continue;
          if (seen.has(id)) window.repeatedMounts.push(id);
          seen.add(id);
        }
      });
      window.watchRows.observe(node, { childList: true, subtree: true });
    });
    await append();
    await p.waitForTimeout(500);
    assert.deepEqual(await p.evaluate(() => {
      window.watchRows.disconnect();
      return window.repeatedMounts;
    }), [], "跟随追加时不应反复挂载旧行");
    assert.equal(await latest.isVisible(), false, "无用户滚动时退出了跟随");
    const position = await list.evaluate((e) => ({
      gap: e.scrollHeight - e.clientHeight - e.scrollTop,
      rows: [...e.querySelectorAll("[data-event-id]")].map(
        (r) => r.dataset.eventId,
      ),
    }));
    assert.ok(position.gap < 20, `未显示最新：${JSON.stringify(position)}`);
    await list.hover();
    await p.mouse.wheel(0, -400);
    await p.waitForTimeout(500);
    const anchor = () =>
      list.evaluate((e) => {
        const top = e.getBoundingClientRect().top;
        const row = [...e.querySelectorAll("[data-event-id]")].find(
          (r) => r.getBoundingClientRect().bottom > top,
        );
        return {
          id: row.dataset.eventId,
          offset: row.getBoundingClientRect().top - top,
        };
      });
    const before = await anchor();
    await append();
    await p.waitForTimeout(500);
    const after = await anchor();
    assert.equal(after.id, before.id);
    assert.ok(
      Math.abs(after.offset - before.offset) < 3,
      JSON.stringify({ before, after }),
    );
    assert.equal(await latest.isVisible(), true);
    await latest.click();
    await p.waitForTimeout(400);
    await append();
    await p.waitForTimeout(500);
    assert.equal(await latest.isVisible(), false);
    await p.close();
  });
  await run("OBS重复语言不写DOM，切换语言仍更新", async () => {
    const p = await browser.newPage();
    await p.addInitScript(() => {
      window.WebSocket = class {
        constructor() {
          window.testSocket = this;
        }
        send() {}
        close() {}
      };
    });
    await p.goto("http://127.0.0.1:15424/obs.html", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await p.waitForFunction(
      () => typeof window.testSocket?.onmessage === "function",
    );
    await p.evaluate(() =>
      window.testSocket.onmessage({
        data: JSON.stringify({ type: "language-test", uiLanguage: "ja" }),
      }),
    );
    const result = await p.evaluate(async () => {
      const changes = [];
      const observer = new MutationObserver((rows) => changes.push(...rows));
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["lang"],
      });
      for (let i = 0; i < 20; i++)
        window.testSocket.onmessage({
          data: JSON.stringify({ type: "language-test", uiLanguage: "ja" }),
        });
      await Promise.resolve();
      const same = changes.length;
      changes.length = 0;
      window.testSocket.onmessage({
        data: JSON.stringify({ type: "language-test", uiLanguage: "en" }),
      });
      await Promise.resolve();
      observer.disconnect();
      return {
        same,
        changed: changes.length,
        lang: document.documentElement.lang,
      };
    });
    assert.equal(result.same, 0, "同语言状态包重复写lang");
    assert.equal(result.changed, 1);
    assert.equal(result.lang, "en");
    await p.close();
  });
} finally {
  await browser.close();
  await server.close();
}
if (failures.length)
  throw new AggregateError(failures, "持续跟随与输出语言回归失败");
