import {chromium} from 'playwright';import assert from 'node:assert/strict';
const base=process.env.UI_TEST_BASE_URL ?? 'http://127.0.0.1:1438';
const browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:360,height:900}});
await page.addInitScript(()=>{performance.setResourceTimingBufferSize(20000);window.testModule=name=>import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes(name)).at(-1)||name)});
await page.goto(`${base}/tests/fixtures/nativeLayoutRepair.html`);await page.waitForFunction(()=>window.setNativeLayoutCase);
for(const scope of ['live','review'])for(const lang of ['zh-CN','zh-Hant','en','ja']){
 await page.evaluate(async({scope,lang})=>{(await window.testModule('/src/i18n/index.ts')).setUiLanguage(lang);window.setNativeLayoutCase({theme:'default',target:scope,width:300,baseSize:24,sampleKeys:['text'],baseSizeCase:true})},{scope,lang});
 await page.locator('.event-menu-trigger').first().click({force:true});await page.getByRole('menu').waitFor();
 const label=lang==='en'?'Read in Chinese':lang==='ja'?'中国語で読む':lang==='zh-CN'?'朗读用户名（中文）':'朗讀使用者名稱（中文）';
 assert.equal(await page.getByRole('menuitem',{name:label,exact:true}).count(),['en','ja'].includes(lang)?1:0);
 if(['en','ja'].includes(lang)){const fits=await page.getByRole('menuitem',{name:label,exact:true}).locator('.truncate').evaluate(el=>el.scrollWidth<=el.clientWidth);assert.ok(fits,`${scope} ${lang} label`);}
 await page.keyboard.press('Escape');
}console.log('Username pronunciation menu: live/review, four locales passed');await browser.close();
