import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "vite";
import { chromium } from "playwright";
import { readFile, readdir } from "node:fs/promises";
const bundle = await build({
  entryPoints: ["tests/fixtures/pageRecovery.tsx"],
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  loader: {
    ".css": "empty",
    ".png": "dataurl",
    ".webp": "dataurl",
    ".svg": "dataurl",
  },
  define: {
    "process.env.NODE_ENV": '"development"',
    __DANMU_BUILD_ID__: '"page-recovery"',
  },
  logLevel: "silent",
});
const files = await readdir("dist/assets");
const css = (
  await Promise.all(
    files
      .filter((x) => /^register-.*\.css$/.test(x))
      .map((x) => readFile("dist/assets/" + x, "utf8")),
  )
).join("\n");
const server = await createServer({
  configFile: false,
  appType: "custom",
  server: { port: 14871, strictPort: true, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  logLevel: "error",
});
server.middlewares.use((_q, r) => {
  r.setHeader("Content-Type", "text/html");
  r.end("<!doctype html><style>" + css + '</style><div id="root"></div>');
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/*", (r) =>
    r.request().resourceType() === "image" ? r.abort() : r.continue(),
  );
  await p.goto("http://localhost:14871/");
  await p.addScriptTag({ content: bundle.outputFiles[0].text });
  await p.locator(".event").first().waitFor();
  await p.waitForTimeout(300);
  await p.locator(".event-area").evaluate((e) => {
    e.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, bubbles: true }));
    e.scrollTop = Math.max(0, e.scrollTop - 500);
  });
  await p.waitForTimeout(250);
  const anchor = await p.locator(".event-area").evaluate((e) => {
    const top = e.getBoundingClientRect().top;
    const row = [...e.querySelectorAll("[data-event-id]")].find(
      (r) => r.getBoundingClientRect().bottom > top,
    );
    return {
      id: row?.getAttribute("data-event-id"),
      offset: row?.getBoundingClientRect().top - top,
    };
  });
  await p.getByRole("button", { name: "切换页面" }).click();
  await p.waitForTimeout(100);
  assert.equal(
    await p.locator(".event-area").count(),
    0,
    "隐藏现场不继续挂载或测量列表",
  );
  for (let i = 0; i < 5; i++)
    await p.getByRole("button", { name: "追加事件" }).click();
  assert.equal(await p.locator("output").innerText(), "770");
  await p.getByRole("button", { name: "切换页面" }).click();
  await p.locator(".event").first().waitFor();
  await p.waitForTimeout(300);
  const restored = await p.locator(".event-area").evaluate((e, id) => {
    const row = [...e.querySelectorAll("[data-event-id]")].find(
      (r) => r.getAttribute("data-event-id") === id,
    );
    return row
      ? row.getBoundingClientRect().top - e.getBoundingClientRect().top
      : null;
  }, anchor.id);
  assert.ok(
    restored !== null && Math.abs(restored - anchor.offset) <= 16,
    JSON.stringify({ anchor, restored }),
  );
  assert.deepEqual(errors, []);
  await p.getByRole("button", { name: "触发页面异常" }).click();
  assert.equal(await p.getByRole("navigation").count(), 1);
  await p.getByRole("button", { name: "修正输入" }).click();
  await p.getByRole("button", { name: "重新打开", exact: true }).click();
  await p.locator(".event").first().waitFor();
  assert.equal(
    await p.locator("[data-startup-fixture]").getByRole("alert").count(),
    1,
  );
  assert.equal(
    await p
      .locator("[data-startup-fixture]")
      .getByRole("button", { name: "重试", exact: true })
      .count(),
    1,
  );
  await p.getByRole("button", { name: "检查回看" }).click();
  await p.locator("#review-recovery .event-row-slot").first().waitFor();
  await p.getByRole("button", { name: "切换回看", exact: true }).click();
  await p.getByRole("button", { name: "追加回看事件" }).click();
  await p.waitForTimeout(100);
  assert.equal(
    await p.locator("#review-recovery .event-row-slot").count(),
    0,
    "隐藏回看不继续测量行",
  );
  await p.getByRole("button", { name: "切换回看", exact: true }).click();
  await p.locator("#review-recovery .event-row-slot").first().waitFor();
  assert.deepEqual(errors, []);
  console.log("现场与回看隐藏恢复、页面隔离和启动失败提示正常");
} finally {
  await browser.close();
  await server.close();
}
