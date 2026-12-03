import{chromium}from'playwright';import fs from'node:fs';import assert from'node:assert/strict';
const b=await chromium.launch({headless:true});try{
 const p=await b.newPage({viewport:{width:900,height:950}});
 p.setDefaultTimeout(15000);
 await p.goto(`${process.env.UI_TEST_BASE_URL??'http://127.0.0.1:1487'}/tests/fixtures/uiScale.html`,{waitUntil:'commit'});
 await p.locator('.settings-search-trigger').waitFor({timeout:90000});
 for(const language of ['zh-CN','zh-Hant','en','ja']){
  const catalog=JSON.parse(fs.readFileSync(`src/i18n/${language}.json`,'utf8'));
  await p.evaluate(async language=>(await import('/src/i18n/index.ts')).setUiLanguage(language),language);
  for(const query of ['内容显示','事件内容','弹幕内容']){
   await p.locator('.settings-search-trigger').click();await p.locator('.settings-search-input-wrap input').fill(query);
   const result=p.locator('.settings-search-result').filter({hasText:catalog['settingsPanel.title23']});assert.equal(await result.count(),1);
   await result.click();
   await p.waitForFunction(()=>{const e=document.querySelector('[data-settings-search="window-content"]'),frame=document.querySelector('.settings-panel-frame');if(!e||!frame)return false;const a=e.getBoundingClientRect(),b=frame.getBoundingClientRect();return a.top>=b.top&&a.bottom<=b.bottom;});
   assert.equal(await p.locator('.settings-subsection-title').filter({hasText:catalog['settingsPanel.title23']}).count(),1);
  }
 }
 console.log('四语内容显示名称与三个新旧搜索词均定位同一设置');
}finally{await b.close();}
