import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.UI_TEST_BASE_URL ?? "http://127.0.0.1:1438";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.addInitScript(() => {
  performance.setResourceTimingBufferSize(20000);
  window.testModule = name => import(performance.getEntriesByType("resource").map(r => r.name).filter(n => n.includes(name)).at(-1) || name);
});
try {
  let release, received;
  const started = new Promise(resolve => { received = resolve; });
  let completed;
  const finished = new Promise(resolve => { completed = resolve; });
  await page.route("**/api.mymemory.translated.net/get?**", async route => {
    received();
    await new Promise(resolve => { release = resolve; });
    await route.fulfill({ json: { responseStatus: 200, responseData: { translatedText: "感谢你的直播。" } } });
    completed();
  });
  await page.goto(`${base}/tests/fixtures/danmakuTranslation.html`);
  await page.evaluate(async () => {
    const { setTranslationSettings } = await window.testModule("/src/translation/store.ts");
    setTranslationSettings({ source: "en", target: "zh-CN", provider: "mymemory" });
  });
  await page.locator("section[aria-labelledby=translation-test-title] button").click();
  await started;
  await page.evaluate(async () => {
    const { setTranslationSettings } = await window.testModule("/src/translation/store.ts");
    setTranslationSettings({ target: "ja" });
  });
  release();
  await finished;
  await page.waitForTimeout(100);
  assert.equal(await page.locator("section[aria-labelledby=translation-test-title] p[lang]").count(), 0);

  await page.goto(`${base}/tests/fixtures/voiceTranslation.html`);
  await page.locator("#voice-template-language").waitFor();
  await page.evaluate(async () => {
    const { setTranslationSettings } = await window.testModule("/src/translation/store.ts");
    setTranslationSettings({ speech: "translated", target: "ja" });
  });
  await page.getByText("当前音色可能不支持日本語译文，请选择对应语种或多语言音色。", { exact: true }).waitFor();
  const voice = page.getByRole("combobox", { name: "语音音色", exact: true });
  await voice.click();
  await page.getByRole("option").filter({ hasText: "SunHi" }).waitFor();
  const korean = (await page.getByRole("option").allTextContents()).filter(text => /SunHi|InJoon|Hyunsu/.test(text));
  assert.equal(korean.length, 3);
  await page.keyboard.press("Escape");
  await page.evaluate(async () => {
    const { useVoiceSettings } = await window.testModule("/src/voice/voiceSettings.ts");
    const state = useVoiceSettings.getState();
    state.setVoiceSettings({ engineVoices: { ...state.engineVoices, "edge-online": "ja-JP-NanamiNeural" } });
  });
  await page.waitForTimeout(50);
  assert.equal(await page.getByText("当前音色可能不支持日本語译文，请选择对应语种或多语言音色。", { exact: true }).count(), 0);
  await page.route("**/src/obs/obsHost.ts?translation-test", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + "\nexport { publish as publishForTest };" });
  });
  const snapshot = await page.evaluate(async () => {
    const { mockIPC } = await import("/node_modules/@tauri-apps/api/mocks.js");
    let sent;
    mockIPC((command, args) => {
      if (command === "obs_send") sent = args.payload;
      return null;
    }, { shouldMockEvents: true });
    const { publishForTest } = await import("/src/obs/obsHost.ts?translation-test");
    const { createObsOutputState } = await import("/src/obs/obsOutputState.ts");
    const { DEFAULT_EVENT_WINDOW_PREFERENCES: defaults } = await import("/src/windows/eventWindowPreferences.ts");
    const { MsgType } = await window.testModule("/src/protocol/types.ts");
    const { useTranslation } = await window.testModule("/src/translation/store.ts");
    const { DEFAULT_TRANSLATION_SETTINGS, translationKey, translationEventKey } = await window.testModule("/src/translation/model.ts");
    const now = Date.now();
    const event = { id: "sticky-sc", roomId: 1, ts: now, msgType: MsgType.SuperChat, user: { uid: 1, uname: "测试" }, sc: { price: 1000, message: "你好" } };
    const model = createObsOutputState(1, { ...defaults, capacity: 1, eventExpiry: { enabled: false, seconds: 60 }, stickyEvents: { ...defaults.stickyEvents, enabled: true, obsEnabled: true } });
    model.accept(event, now);
    model.accept({ id: "next", roomId: 1, ts: now + 1, msgType: MsgType.Danmu, text: "下一条", user: { uid: 2, uname: "测试二" } }, now + 1);
    const settings = { ...DEFAULT_TRANSLATION_SETTINGS, target: "en" };
    const key = translationKey(event, "en", settings);
    useTranslation.setState({ settings, results: { [key]: { key, eventKey: translationEventKey(event), source: "你好", target: "en", text: "Hello", createdAt: now } } });
    publishForTest({ model, connection: {}, snapshot: { roomId: 1 }, clients: new Set(["test"]), query: {}, sampleAt: now + 2, sequence: 0, updates: new Map() });
    await Promise.resolve();
    return { events: sent.events.map(event => event.id), sticky: sent.sticky.map(card => card.event.id), translations: Object.values(sent.translation.results).map(result => result.text) };
  });
  assert.deepEqual(snapshot, { events: ["next"], sticky: ["sticky-sc"], translations: ["Hello"] });
  console.log("Translation results ignore previous settings; real Korean voices and language reminders passed");
} finally {
  await browser.close();
}
