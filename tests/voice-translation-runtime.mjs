import assert from "node:assert/strict";
import { chromium } from "playwright";
const b = await chromium.launch({ headless: true }),
  p = await b.newPage();
await p.addInitScript(() => {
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
await p.goto("http://127.0.0.1:1438/tests/fixtures/voiceTranslation.html");
await p.getByRole("combobox", { name: "模板语言", exact: true }).waitFor();
const report = await p.evaluate(async () => {
  const model = await window.testModule("/src/translation/model.ts"),
    fields = await window.testModule("/src/translation/eventFields.ts");
  const { useTranslation } = await window.testModule(
    "/src/translation/store.ts",
  );
  const { useVoiceSettings, DEFAULT_VOICE_SETTINGS } = await window.testModule(
    "/src/voice/voiceSettings.ts",
  );
  const runtime = await window.testModule("/src/translation/runtime.ts"),
    { renderVoiceEventTemplate } = await window.testModule(
      "/src/voice/voiceTemplates.ts",
    );
  const { MsgType } = await window.testModule("/src/protocol/types.ts");
  useVoiceSettings.getState().setVoiceSettings(DEFAULT_VOICE_SETTINGS);
  const samples = [
    { msgType: MsgType.Danmu, text: "你好" },
    { msgType: MsgType.SuperChat, sc: { message: "你好", price: 30 } },
    { msgType: MsgType.Gift, gift: { name: "小心心", count: 2, totalRmb: 10 } },
    {
      msgType: MsgType.Gift,
      gift: {
        name: "小心心",
        blindGiftName: "盲盒",
        count: 2,
        blindHitPriceRmb: 5,
      },
    },
    {
      msgType: MsgType.GuardBuy,
      guard: { level: 1, count: 3, unit: "月", priceRmb: 414 },
      text: "陪伴主播的第123天",
    },
    {
      msgType: MsgType.GuardHonor,
      honor: {
        firstLine: "恭喜主播<%Orange%>",
        secondLine: "舰队规模突破<%100%>",
      },
    },
    {
      msgType: MsgType.AnchorLotStart,
      lottery: { awardName: "小心心", awardNum: 1 },
    },
    { msgType: MsgType.RedPocketStart, lottery: { totalPrice: 5000 } },
    { msgType: MsgType.RedPocketWinner },
    { msgType: MsgType.AnchorLotAward },
    { msgType: MsgType.Interact, interactKind: "follow", text: "关注了主播" },
    { msgType: MsgType.Warning, text: "直播间被超管警告" },
  ].map((e, i) => ({
    ...e,
    id: "synthetic-" + i,
    roomId: 1,
    ts: 1,
    user: { uid: "1", uname: "Orange小橙" },
  }));
  const results = [];
  for (const target of ["zh-CN", "zh-TW", "en", "ja", "ko"]) {
    const settings = {
      ...model.DEFAULT_TRANSLATION_SETTINGS,
      enabled: true,
      speech: "translated",
      target,
    };
    const cache = {};
    for (const event of samples) {
      const inputs = model.translationText(event)
        ? [event]
        : fields
            .eventTranslationFields(event)
            .map((f) => fields.fieldEvent(event, f));
      for (const input of inputs) {
        const key = model.translationKey(input, target, settings);
        cache[key] = {
          key,
          eventKey: model.translationEventKey(input),
          source: model.translationText(input),
          target,
          text:
            target === "zh-CN"
              ? model.translationText(input)
              : model.translationText(input) === "你好"
                ? {
                    en: "Hello",
                    ja: "こんにちは",
                    ko: "안녕하세요",
                    "zh-TW": "你好",
                  }[target]
                : fields.translateEventLabel(
                    model.translationText(input),
                    target,
                  ),
          createdAt: Date.now(),
        };
      }
    }
    useTranslation.setState({ settings, results: cache, error: "" });
    for (const event of samples) {
      const prepared = await runtime.translateVoiceEvent(event);
      if (!prepared) throw Error("missing " + target + event.msgType);
      if (prepared.msgType !== event.msgType) throw Error("category changed");
      const text = renderVoiceEventTemplate(
        prepared,
        useVoiceSettings.getState(),
      ).text;
      if (!text) throw Error("empty " + event.msgType);
      results.push({ target, type: event.msgType, text });
    }
  }
  const { createVoiceController } = await window.testModule(
    "/src/voice/voiceController.ts",
  );
  const spoken = [];
  let prepareCount = 0;
  const settings = {
    ...useVoiceSettings.getState(),
    enabled: true,
    usernameReading: "pinyin",
    eventIntervalSeconds: 0,
    eventEnabled: Object.fromEntries(
      Object.keys(useVoiceSettings.getState().eventEnabled).map((k) => [
        k,
        true,
      ]),
    ),
  };
  const c = createVoiceController({
    provider: {
      listVoices: async () => [],
      synthesize: async (r) => {
        spoken.push({ text: r.text, voice: r.voice });
        return new Uint8Array([1]);
      },
      cancel: async () => {},
    },
    usernameProvider: {
      listVoices: async () => [],
      synthesize: async (r) => {
        spoken.push({ text: r.text, voice: r.voice });
        return new Uint8Array([1]);
      },
      cancel: async () => {},
    },
    audioOutput: {
      play: async () => {},
      stop: async () => {},
      pause: async () => {},
      resume: async () => {},
      skip: async () => {},
    },
    getSettings: () => settings,
    getOnlyGuardEntry: () => false,
    prepareEvent: async (e) => {
      prepareCount++;
      return runtime.translatedVoiceEvent(e, "en", "Hello");
    },
  });
  c.start();
  c.acceptCommittedEvent(samples[0]);
  await new Promise((r) => setTimeout(r, 20));
  c.speakEvent(samples[0]);
  await new Promise((r) => setTimeout(r, 20));
  c.speakEvent(runtime.translatedVoiceEvent(samples[0], "ja", "こんにちは"));
  await new Promise((r) => setTimeout(r, 20));
  c.speakEvent(samples[0], "username");
  await new Promise((r) => setTimeout(r, 20));
  c.stop();
  const custom = [
    { kind: "text", value: "custom " },
    { kind: "field", field: "username" },
  ];
  useVoiceSettings
    .getState()
    .setVoiceSettings({
      templates: { ...useVoiceSettings.getState().templates, gift: custom },
    });
  if (runtime.translatedVoiceEvent(samples[2], "en") !== undefined)
    throw Error("missing template silently used");
  return {
    results,
    spoken,
    prepareCount,
    error: useTranslation.getState().error,
  };
});
assert.equal(report.prepareCount, 1);
assert.equal(report.spoken[0].text, "Orange xiao cheng says: Hello");
assert.equal(report.spoken[1].text, "Orange xiao cheng说：你好");
assert.equal(report.spoken[2].text, "Orange xiao chengさん：こんにちは");
assert.equal(report.spoken[3].text, "Orange小橙");
assert.equal(report.spoken[3].voice, "zh-CN-XiaoxiaoNeural");
assert.equal(report.error, "templateUnavailable");
console.log(JSON.stringify(report, null, 2));
await b.close();
