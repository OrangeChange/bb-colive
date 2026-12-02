import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
const output = process.env.UI_TEST_OUTPUT ?? "artifacts/translation-menu";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 700, height: 850 } });
let calls = 0;
await page.route("https://api.mymemory.translated.net/**", (route) => {
  calls++;
  return route.fulfill({
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify({
      responseStatus: 200,
      responseData: {
        translatedText: calls === 1 ? "First gift name" : "Refreshed gift name",
      },
    }),
  });
});
await page.goto(
  `${process.env.UI_TEST_BASE_URL ?? "http://127.0.0.1:1438"}/tests/fixtures/nativeLayoutRepair.html`,
);
await page.waitForFunction(() => window.setNativeLayoutCase);
await page.evaluate(async () => {
  const samples = await import("/tests/fixtures/nativeEventSamples.ts");
  for (const key of ["normal-gift", "free-gift"]) {
    const sample = samples.nativeEventSamples.find((x) => x.key === key);
    sample.event = {
      ...sample.event,
      id: key,
      ts: 1,
      gift: { ...sample.event.gift, name: "星光礼物" },
    };
  }
  const url = performance
    .getEntriesByType("resource")
    .map((x) => x.name)
    .filter((x) => x.includes("/src/translation/store.ts"))
    .at(-1);
  const { useTranslation } = await import(url);
  useTranslation.setState({
    settings: {
      ...useTranslation.getState().settings,
      provider: "mymemory",
      source: "zh-CN",
      target: "en",
      enabled: true,
      outputs: { main: { mode: "translated" } },
    },
    results: {},
    error: "",
  });
  window.setNativeLayoutCase({
    theme: "default",
    target: "live",
    width: 600,
    baseSize: 16,
    baseSizeCase: true,
    dark: false,
    avatar: true,
    sampleKeys: ["normal-gift", "free-gift"],
  });
});
const triggers = page.locator(".event-menu-trigger");
await triggers.first().click();
await page.getByText("翻译", { exact: true }).click();
await page.getByText("First gift name", { exact: true }).first().waitFor();
assert.equal(calls, 1);
await triggers.first().click();
await page.getByText("重新翻译", { exact: true }).click();
await page.getByText("Refreshed gift name", { exact: true }).waitFor();
assert.equal(
  await page.getByText("First gift name", { exact: true }).count(),
  1,
);
assert.equal(calls, 2);
await page.screenshot({
  path: output + "/menu-retranslation.png",
  fullPage: true,
});
console.log(
  "Event menu refresh updated one gift without replacing the shared name on another event",
);
await browser.close();
