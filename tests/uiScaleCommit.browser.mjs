import {chromium} from 'playwright';import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:900,height:950}});
 await page.goto(`${process.env.UI_TEST_BASE_URL??'http://127.0.0.1:1476'}/tests/fixtures/uiScale.html`,{waitUntil:'commit'});
 const row=page.locator('[data-settings-search="ui-scale"]'),thumb=row.getByRole('slider');
 await thumb.waitFor({timeout:90000});await row.scrollIntoViewIfNeeded();
 const slider=row.locator('[data-slot="slider"]'),box=await slider.boundingBox(),knob=await thumb.boundingBox();
 await page.mouse.move(knob.x+knob.width/2,knob.y+knob.height/2);await page.mouse.down();
 await page.mouse.move(box.x+box.width*.7,knob.y+knob.height/2,{steps:12});
 const draft=Number(await thumb.getAttribute('aria-valuenow'));assert.notEqual(draft,100);
 assert.deepEqual(await page.evaluate(()=>window.uiScaleTest.changes),[],'按住拖动时不能应用全局缩放');
 assert.equal(await page.evaluate(()=>window.uiScaleTest.store.getState().uiScale),1);
 assert((await row.innerText()).includes(draft+'%'));
 await page.mouse.up();assert.deepEqual(await page.evaluate(()=>window.uiScaleTest.changes),[draft/100]);
 await thumb.focus();await page.keyboard.press('ArrowLeft');assert.equal(await page.evaluate(()=>window.uiScaleTest.store.getState().uiScale),(draft-5)/100);
 const committed=await thumb.getAttribute('aria-valuenow');
 const start=await thumb.boundingBox();await page.mouse.move(start.x+start.width/2,start.y+start.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width*.3,start.y+start.height/2,{steps:6});
 await thumb.dispatchEvent('pointercancel',{pointerId:1,bubbles:true});await page.mouse.up();assert.equal(await thumb.getAttribute('aria-valuenow'),committed);
 await page.evaluate(()=>window.uiScaleTest.store.getState().setUiScale(1));assert.equal(await thumb.getAttribute('aria-valuenow'),'100');
 const changesBefore=await page.evaluate(()=>window.uiScaleTest.changes.length),original=await thumb.boundingBox();
 await page.mouse.move(original.x+original.width/2,original.y+original.height/2);await page.mouse.down();
 await page.mouse.move(box.x+box.width*.8,original.y+original.height/2,{steps:5});await page.mouse.move(original.x+original.width/2,original.y+original.height/2,{steps:5});await page.mouse.up();
 assert.equal(await page.evaluate(()=>window.uiScaleTest.changes.length),changesBefore,'拖回原值不提交');
 await page.evaluate(()=>window.uiScaleTest.store.getState().setUiScale(1.05));assert.equal(await thumb.getAttribute('aria-valuenow'),'105');
 console.log('界面比例：拖动暂存，松开应用一次，键盘、取消和外部设置同步通过');
}finally{await browser.close()}
