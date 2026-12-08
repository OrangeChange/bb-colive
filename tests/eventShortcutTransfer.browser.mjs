import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({headless:true});
try{
 const p=await b.newPage({viewport:{width:900,height:950}});
 await p.goto(`${process.env.UI_TEST_BASE_URL??'http://127.0.0.1:1487'}/tests/fixtures/uiScale.html`,{waitUntil:'commit'});
 const picker=p.locator('.settings-shortcut-picker').first(),upper=picker.locator('.settings-shortcut-selected-list'),lower=picker.locator('.settings-shortcut-add-group');
 await picker.waitFor({timeout:90000});await picker.evaluate(e=>e.scrollIntoView({block:'center'}));
 const items=()=>upper.locator('[data-shortcut-action]').evaluateAll(es=>es.map(e=>e.dataset.shortcutAction));
 const drag=async(source,target,escape=false)=>{const handle=await source.locator('[data-shortcut-handle]').count()?source.locator('[data-shortcut-handle]'):source;const a=await handle.boundingBox(),z=await target.boundingBox();await p.mouse.move(a.x+a.width/2,a.y+a.height/2);await p.mouse.down();await p.mouse.move(z.x+z.width/2,z.y+z.height/2,{steps:15});if(escape)await p.keyboard.press('Escape');await p.mouse.up();};
 assert.deepEqual(await items(),['speak','favorite','mark']);
 assert.equal(await lower.locator('button:disabled').count(),0);
 await drag(lower.locator('[data-shortcut-action="copy"]'),upper);assert.deepEqual(await items(),['speak','favorite','mark']);
 await drag(upper.locator('[data-shortcut-action="favorite"]'),lower);assert.deepEqual(await items(),['speak','mark']);
 await drag(lower.locator('[data-shortcut-action="copy"]'),upper);assert((await items()).includes('copy'));
 await drag(upper.locator('[data-shortcut-action="copy"]'),lower,true);assert((await items()).includes('copy'));
 for(const action of await items())await drag(upper.locator(`[data-shortcut-action="${action}"]`),lower);
 assert.deepEqual(await items(),[]);
 await drag(lower.locator('[data-shortcut-action="translate"]'),upper);assert.deepEqual(await items(),['translate']);
 await lower.locator('[data-shortcut-action="copy"]').focus();await p.keyboard.press('Enter');assert.deepEqual(await items(),['translate','copy']);
 await upper.locator('[data-shortcut-action="copy"]').focus();await p.keyboard.press('ArrowUp');assert.deepEqual(await items(),['copy','translate']);
 await p.keyboard.press('Delete');assert.deepEqual(await items(),['translate']);
 assert(await lower.locator('[data-shortcut-action="copy"]').evaluate(e=>document.activeElement===e));
 console.log('快捷菜单跨区添加、移除、满额、空区、取消与键盘操作通过');
}finally{await b.close();}
