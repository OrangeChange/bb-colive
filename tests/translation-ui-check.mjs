import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base=process.env.UI_TEST_BASE_URL ?? 'http://127.0.0.1:1438';
const output=process.env.UI_TEST_OUTPUT ?? 'artifacts/translation';
await mkdir(output,{recursive:true});
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1040,height:900}});
await page.addInitScript(()=>{performance.setResourceTimingBufferSize(20000);window.testModule=name=>import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes(name)).at(-1)||name);});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(`${base}/tests/fixtures/danmakuTranslation.html`);
await page.getByRole('heading',{name:'事件翻译',exact:true}).waitFor();
for(const lang of ['zh-CN','zh-Hant','en','ja']){
 await page.evaluate(async lang=>(await window.testModule('/src/i18n/index.ts')).setUiLanguage(lang),lang);
 for(const width of [1040,360]){
  await page.setViewportSize({width,height:1000});
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),dark);
   for(const provider of ['mymemory','libretranslate','gemini','openai','claude','deepl','google','microsoft','baidu','youdao','caiyun','http']){
    await page.evaluate(async provider=>{const {setTranslationSettings}=await window.testModule('/src/translation/store.ts');setTranslationSettings({provider});},provider);
    await page.waitForTimeout(30);
    const details=page.locator('details');if(await details.count())await details.evaluateAll(els=>els.forEach(el=>el.open=true));
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    assert.equal(overflow,false,`${lang} ${width} ${dark} ${provider}`);
   }
   await page.evaluate(async()=>{const {setTranslationSettings}=await window.testModule('/src/translation/store.ts');setTranslationSettings({provider:'mymemory'});});
   await page.screenshot({path:`${output}/panel-${lang}-${width}-${dark}.png`,fullPage:true});
  }
 }
}
assert.deepEqual(errors,[]);console.log("Translation panel: 192 cases passed");await browser.close();
