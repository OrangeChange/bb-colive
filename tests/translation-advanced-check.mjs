import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const base=process.env.UI_TEST_BASE_URL ?? 'http://127.0.0.1:1438';
const output=process.env.UI_TEST_OUTPUT ?? 'artifacts/translation';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:360,height:1000}});
await page.addInitScript(()=>{performance.setResourceTimingBufferSize(20000);window.testModule=name=>import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes(name)).at(-1)||name)});
await page.goto(`${base}/tests/fixtures/danmakuTranslation.html`);await page.getByRole('heading',{name:'事件翻译',exact:true}).waitFor();
for(const lang of ['zh-CN','en','ja','zh-Hant']) {
 await page.evaluate(async lang=>(await window.testModule('/src/i18n/index.ts')).setUiLanguage(lang),lang);
 for(const provider of ['google','deepl','microsoft','youdao','http']) {
  await page.evaluate(async provider=>(await window.testModule('/src/translation/store.ts')).setTranslationSettings({provider,options:{edition:'advanced',project:'demo',region:'us-central1'}}),provider);
  await page.locator('details').evaluateAll(els=>els.forEach(el=>el.open=true));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${lang} ${provider}`);
  assert.equal(await page.locator('body').innerText().then(text=>text.includes('undefined')),false);
  if(lang==='zh-CN')await page.screenshot({path:`${output}/advanced-${provider}.png`,fullPage:true});
 }
}
console.log('Advanced service settings fit all four locales at 360px');await browser.close();
