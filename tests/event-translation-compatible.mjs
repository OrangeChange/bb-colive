import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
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
});
await page.goto(
  `${process.env.UI_TEST_BASE_URL || "http://127.0.0.1:1438"}/tests/fixtures/compatiblePublicFeatures.html`,
);
await page.waitForFunction(() => window.setCompatibleEvents);
await page.waitForTimeout(500);
await page.evaluate(async () => {
  const { useTranslation } = await window.testModule(
    "/src/translation/store.ts",
  );
  useTranslation.setState((s) => ({
    settings: { ...s.settings, enabled: true, target: "en" },
  }));
  window.setCompatibleEvents(
    window.compatibleEvents.filter((event) => event.id === "shared-gift"),
  );
});
await page.waitForTimeout(2000);
const frames = {};
for (const mode of ["blc", "open", "laplace"]) {
  frames[mode] = await page
    .locator(`[data-mode=${mode}] iframe`)
    .elementHandle()
    .then((e) => e.contentFrame());
  await frames[mode].evaluate(
    () =>
      (window.giftBefore = document.querySelector(
        "yt-live-chat-paid-message-renderer",
      )),
  );
}
await page.evaluate(async () => {
  const { useTranslation } = await window.testModule(
    "/src/translation/store.ts",
  );
  const { eventTranslationFields, fieldEvent } = await window.testModule(
    "/src/translation/eventFields.ts",
  );
  const { translationKey, translationEventKey } = await window.testModule(
    "/src/translation/model.ts",
  );
  const settings = useTranslation.getState().settings,
    results = {};
  for (const event of window.compatibleEvents)
    for (const field of eventTranslationFields(event)) {
      const e = fieldEvent(event, field),
        key = translationKey(e, "en", settings);
      results[key] = {
        key,
        eventKey: translationEventKey(e),
        source: field.text,
        target: "en",
        text: "Sample Gift",
        createdAt: 1,
      };
    }
  useTranslation.setState({ results });
});
await page.waitForTimeout(1500);
for (const mode of ["blc", "open", "laplace"]) {
  assert.match(
    await frames[mode].locator("body").innerText(),
    /Sample Gift/,
    mode,
  );
  if (mode !== "laplace")
    assert.ok(
      await frames[mode].evaluate(
        () =>
          window.giftBefore ===
          document.querySelector("yt-live-chat-paid-message-renderer"),
      ),
      mode + " retained row",
    );
}
await page.screenshot({
  path: process.env.UI_TEST_OUTPUT || "events-compatible.png",
  fullPage: true,
});
console.log(
  "Gift fields updated in three compatible renderers; BLC/OpenLive rows retained",
);
await browser.close();
