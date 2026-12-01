import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
const base=process.env.UI_TEST_BASE_URL ?? 'http://127.0.0.1:1438';
const output=process.env.UI_TEST_OUTPUT ?? 'artifacts/translation';
await mkdir(output,{recursive:true});
import { chromium } from 'playwright';
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1040,height:900}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto(`${base}/tests/fixtures/danmakuTranslation.html`);
await page.getByRole('heading',{name:'弹幕翻译',exact:true}).waitFor();
for(const lang of ['zh-CN','zh-Hant','en','ja']){
 await page.evaluate(async lang=>(await import('/src/i18n/index.ts')).setUiLanguage(lang),lang);
 for(const width of [1040,360]){
  await page.setViewportSize({width,height:1000});
  for(const dark of [false,true]){
   await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),dark);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
   assert.equal(overflow,false,`${lang} ${width} ${dark}`);
   await page.screenshot({path:`${output}/panel-${lang}-${width}-${dark}.png`,fullPage:true});
  }
 }
}
assert.deepEqual(errors,[]);console.log("Translation panel: 16 cases passed");await browser.close();
