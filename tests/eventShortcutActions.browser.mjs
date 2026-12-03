import{chromium}from'playwright';import assert from'node:assert/strict';
const b=await chromium.launch({headless:true});try{
 const p=await b.newPage();
 await p.route('**/src/translation/runtime.ts*',r=>r.fulfill({contentType:'application/javascript',body:'export const isTranslatableEvent=e=>!!e.text;export const requestTranslation=async()=>{(window.shortcutCalls??=[]).push("translate")};export const requestUsernamePronunciation=async()=>{};'}));
 await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedText=text}}}));
 await p.goto(`${process.env.UI_TEST_BASE_URL??'http://127.0.0.1:1487'}/tests/fixtures/eventShortcuts.html`,{waitUntil:'commit'});await p.waitForFunction(()=>window.setShortcutCase);
 await p.locator('.event-row-with-menu').hover();const quick=p.locator('.event-quick-action');assert.equal(await quick.count(),3);
 await quick.nth(0).click();await quick.nth(1).click();await quick.nth(2).click();
 assert.deepEqual(await p.evaluate(()=>window.shortcutCalls),['translate','context']);assert.equal(await p.evaluate(()=>window.copiedText),'测试正文');
 await p.evaluate(()=>window.setShortcutCase({actions:['profile','context','copy'],scope:'review',user:true,text:true,context:true,profile:true}));await quick.nth(0).click();assert.equal(await p.evaluate(()=>window.shortcutCalls.at(-1)),'profile');
 await p.evaluate(()=>window.setShortcutCase({actions:['profile','context','translate'],scope:'live',user:false,text:false,context:false,profile:true}));await p.waitForFunction(()=>document.querySelectorAll('.event-quick-action').length===0);
 console.log('翻译、复制、上下文、用户主页快捷动作及无适用内容隐藏通过');
}finally{await b.close();}
