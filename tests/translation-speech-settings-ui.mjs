import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.addInitScript(() => {
  performance.setResourceTimingBufferSize(20000);
  window.testModule = name => import(performance.getEntriesByType("resource").map(r => r.name).filter(n => n.includes(name)).at(-1) || name);
  window.spokenEvents = [];
});
await page.route("**/src/voice/voiceRuntime.ts*", route => route.fulfill({
  contentType: "application/javascript",
  body: "export const voiceController = { speakEvent(event) { window.spokenEvents.push(event); return true; } };",
}));
let release, notifyRequest;
await page.route("**/api.mymemory.translated.net/get?**", async route => {
  notifyRequest();
  await new Promise(resolve => { release = resolve; });
  await route.fulfill({ json: { responseStatus: 200, responseData: { translatedText: "翻訳結果" } } });
});
try {
  await page.goto("http://127.0.0.1:1438/tests/fixtures/danmakuTranslation.html");
  for (const mode of ["automatic", "manual"])
    for (const category of ["chat", "gift"]) {
      const requested = new Promise(resolve => { notifyRequest = resolve; });
      await page.evaluate(async ({ mode, category }) => {
        const { useTranslation, setTranslationSettings } = await window.testModule("/src/translation/store.ts");
        setTranslationSettings({ source: "en", target: "ja", speech: "translated", provider: "mymemory", enabled: true });
        useTranslation.setState({ results: {} });
        const runtime = await window.testModule("/src/translation/runtime.ts");
        const event = { id: `${mode}-${category}`, roomId: 1, ts: 1, msgType: category === "chat" ? 0 : 1, text: category === "chat" ? "Thank you for the stream!" : undefined, gift: category === "gift" ? { name: "Blue flower", count: 1 } : undefined };
        window.speechFinished = false;
        const request = mode === "automatic" ? runtime.translateVoiceEvent(event) : runtime.requestTranslation(event, "main", true);
        request.then(result => { window.speechResult = result; window.speechFinished = true; });
      }, { mode, category });
      await requested;
      await page.evaluate(async () => {
        const { setTranslationSettings } = await window.testModule("/src/translation/store.ts");
        setTranslationSettings({ target: "ko" });
      });
      release();
      await page.waitForFunction(() => window.speechFinished);
      const result = await page.evaluate(() => ({ result: window.speechResult, spoken: window.spokenEvents.length }));
      assert.equal(result.result, undefined, `${mode} ${category}: stale speech`);
      assert.equal(result.spoken, 0, `${mode} ${category}: stale event played`);
    }
  console.log("Changing target language cancels pending automatic and manual translated speech for chat and event fields");
} finally {
  await browser.close();
}
