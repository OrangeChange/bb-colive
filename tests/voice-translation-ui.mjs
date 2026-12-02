import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
const out = process.env.UI_TEST_OUTPUT ?? "artifacts/voice-translation";
await mkdir(out, { recursive: true });
const b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1200, height: 1000 } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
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
const language = p.getByRole("combobox", { name: "模板语言", exact: true });
await language.waitFor();
console.log("mounted");
await language.click();
await p.getByRole("option", { name: "English", exact: true }).click();
assert.equal(
  await p.evaluate(
    async () =>
      (
        await window.testModule("/src/translation/store.ts")
      ).useTranslation.getState().settings.target,
  ),
  "zh-CN",
);
await p.evaluate(async () => {
  const s = (
    await window.testModule("/src/voice/voiceSettings.ts")
  ).useVoiceSettings.getState();
  s.setVoiceSettings({
    templates: {
      ...s.templates,
      danmu: [
        { kind: "field", field: "username" },
        { kind: "text", value: "自定义：" },
        { kind: "field", field: "content" },
      ],
    },
  });
});
await p
  .getByText("原文已自定义，请生成、编辑或确认此版本。", { exact: true })
  .waitFor();
await p.getByRole("button", { name: "使用此版本", exact: true }).click();
await p.reload();
await language.waitFor();
await language.click();
await p.getByRole("option", { name: "English", exact: true }).click();
assert.equal(
  await p
    .getByText("原文已自定义，请生成、编辑或确认此版本。", { exact: true })
    .count(),
  0,
);
await p.evaluate(async () => {
  const s = (
    await window.testModule("/src/voice/voiceSettings.ts")
  ).useVoiceSettings.getState();
  s.setVoiceSettings({
    templates: {
      ...s.templates,
      danmu: [
        { kind: "field", field: "username" },
        { kind: "text", value: "更改：" },
        { kind: "field", field: "content" },
      ],
    },
  });
});
await p
  .getByText("原文已修改，请更新或确认此版本。", { exact: true })
  .waitFor();
const savedVersion=await p.evaluate(async()=>JSON.stringify((await window.testModule('/src/voice/voiceSettings.ts')).useVoiceSettings.getState().localizedTemplates));
await p.route('https://api.mymemory.translated.net/**',route=>route.fulfill({json:{responseStatus:200,responseData:{translatedText:'Missing fields'}}}));
await p.getByRole('button',{name:'生成译本',exact:true}).click();
await p.getByRole('alert').filter({hasText:'生成的模板字段不完整'}).waitFor();
assert.equal(await p.evaluate(async()=>JSON.stringify((await window.testModule('/src/voice/voiceSettings.ts')).useVoiceSettings.getState().localizedTemplates)),savedVersion);
for (const lang of ["zh-CN", "zh-Hant", "en", "ja"]) {
  await p.evaluate(
    async (lang) =>
      (await window.testModule("/src/i18n/index.ts")).setUiLanguage(lang),
    lang,
  );
  for (const width of [1200, 420])
    for (const dark of [false, true]) {
      await p.setViewportSize({ width, height: 1000 });
      await p.evaluate(
        (dark) => document.documentElement.classList.toggle("dark", dark),
        dark,
      );
      await p.locator("#voice-template-language").scrollIntoViewIfNeeded();
      const overflowing = await p
        .locator(".voice-panel-root")
        .evaluate((e) => e.scrollWidth > e.clientWidth + 1);
      assert.equal(overflowing, false, `${lang}/${width}/${dark}`);
      await p.screenshot({
        path: `${out}/templates-${lang}-${width}-${dark}.png`,
      });
    }
}
await p.evaluate(async()=> (await window.testModule('/src/i18n/index.ts')).setUiLanguage('zh-CN'));
await p.setViewportSize({width:420,height:1000});
await p.evaluate(()=>document.documentElement.style.fontSize='20px');
for(const name of ['礼物','盲盒','大航海','天选','红包','醒目留言']) {
  await p.getByRole('button',{name,exact:true}).click();
  await p.locator('#voice-template-language').scrollIntoViewIfNeeded();
  const overflow=await p.locator('.voice-template-flow').evaluate(e=>[...e.children].some(child=>child.getBoundingClientRect().right > e.getBoundingClientRect().right+1));
  assert.equal(overflow,false,name);
}
await p.getByRole('button',{name:'大航海',exact:true}).click();
await p.screenshot({path:`${out}/guard-narrow-large.png`});
const textWidths=await p.locator('.voice-template-text').evaluateAll(inputs=>inputs.filter(input=>input.value.trim()&&/^[\x20-\x7E]+$/.test(input.value)&&input.value.length<20).map(input=>{
 const style=getComputedStyle(input),canvas=document.createElement('canvas'),context=canvas.getContext('2d');context.font=style.font;
 return {text:input.value,width:input.getBoundingClientRect().width,measured:context.measureText(input.value).width};
}));
assert.ok(textWidths.length);
for(const item of textWidths)assert.ok(item.width<=item.measured+12,JSON.stringify(item));
assert.deepEqual(errors, []);
await b.close();
console.log(
  "Voice editor versions, persistence, stale notices and four-locale layouts passed",
);
