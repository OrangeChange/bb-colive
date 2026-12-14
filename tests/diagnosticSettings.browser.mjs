import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir} from 'node:fs/promises';
const output=process.env.BB_COLIVE_TEST_OUTPUT??'.superpowers/diagnostic-layout';
await mkdir(output,{recursive:true});
const server=await createServer({server:{host:'127.0.0.1',port:15409},optimizeDeps:{entries:['tests/fixtures/diagnosticSettings.html']},logLevel:'error'});
await server.listen();const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1000,height:800}});const errors=[];page.setDefaultTimeout(15000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{let id=0;window.__TAURI_INTERNALS__={transformCallback:()=>++id,unregisterCallback:()=>{},invoke:async(command,args)=>{if(command==='plugin:event|listen')return ++id;if(command==='plugin:event|unlisten')return;if(command==='plugin:dialog|save')return args.options.defaultPath;throw Error(command)}};});
 await page.goto('http://127.0.0.1:15409/tests/fixtures/diagnosticSettings.html',{timeout:120000});
 const label=k=>page.evaluate(async k=>(await import('/src/i18n/index.ts')).uiText(k),k);
 const button=async k=>page.getByRole('button',{name:await label(k),exact:true});
 const choose=async k=>{await page.getByRole('combobox').click();await page.getByRole('option',{name:await label(k),exact:true}).click()};
 for(const lang of ['zh-CN','zh-Hant','en','ja']){
  await page.evaluate(async lang=>(await import('/src/i18n/index.ts')).setUiLanguage(lang),lang);
  assert.equal((await page.getByRole('combobox').innerText()).trim(),await label('diagnostics.range.auto'));
  for(const width of [400,320,240]){
   await page.locator('.settings-panel-frame').evaluate((e,w)=>e.style.width=`${w}px`,width);
   await page.locator('.diagnostic-range-select').waitFor();
   assert.equal(await page.locator('.diagnostic-settings').evaluate(e=>e.scrollWidth<=e.clientWidth),true,`${lang}/${width}`);
   const top=await page.locator('.diagnostic-record-actions > button').all();
   const bottom=await page.locator('.diagnostic-export-row > button').all();
   for(let i=0;i<2;i++){
    const a=await top[i].boundingBox(),b=await bottom[i].boundingBox();
    assert.ok(Math.abs(a.x-b.x)<1&&Math.abs(a.width-b.width)<1,`${lang}/${width} column ${i} alignment`);
   }
   for(const el of await page.locator('.diagnostic-settings button').all())assert.equal(await el.evaluate(e=>e.scrollWidth<=e.clientWidth+1),true,`${lang}/${width} control overflow`);
  }
  await page.locator('.settings-panel-frame').evaluate(e=>e.style.width='400px');
  await page.locator('.diagnostic-settings').screenshot({path:`${output}/${lang}.png`});
 }
 await page.evaluate(async()=>(await import('/src/i18n/index.ts')).setUiLanguage('zh-CN'));
 await (await button('diagnosticSettings.DiagnosticSettings20')).click();assert.equal(await page.evaluate(()=>window.directoryOpened),1);
 await choose('diagnostics.capture.recent');assert.equal(await page.evaluate(()=>window.exports.length),0);
 await (await button('diagnosticSettings.DiagnosticSettings17')).click();await page.waitForFunction(()=>window.exports.length===1);assert.deepEqual(await page.evaluate(()=>window.exports[0].selection),{});
 assert.match(await page.evaluate(()=>window.exports[0].path),/-diagnostic\.zip$/);await page.getByText(await label('diagnostics.export.saved'),{exact:true}).waitFor();
 await choose('diagnostics.range.full');assert.equal(await page.evaluate(()=>window.exports.length),1);
 await (await button('diagnosticSettings.DiagnosticSettings17')).click();await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>window.exports.length),1);
 await page.evaluate(async()=>{const {diagnosticCollection}=await import('/src/diagnostics/collection.ts');diagnosticCollection.start(['scene'],null)});
 await (await button('diagnostics.capture.stop')).waitFor();
 const exportBefore=await page.locator('.diagnostic-export-row').boundingBox();
 const directory=await(await button('diagnosticSettings.DiagnosticSettings20')).boundingBox();
 const state=await page.locator('.diagnostic-collection-status').boundingBox();
 assert.ok(state.x>=directory.x+directory.width && Math.abs((state.y+state.height/2)-(directory.y+directory.height/2))<1);
 assert.equal(await page.locator('.diagnostic-record-actions + [role=status]').count(),0);
 await page.getByRole('combobox').click();
 assert.equal(await page.getByRole('option',{name:await label('diagnostics.range.collection'),exact:true}).count(),1);
 assert.equal(await page.getByRole('option',{name:await label('diagnostics.range.auto'),exact:true}).count(),1);
 await page.getByRole('option',{name:await label('diagnostics.range.collection'),exact:true}).click();
 await (await button('diagnosticSettings.DiagnosticSettings17')).click();await page.getByRole('dialog').getByRole('checkbox').check();await page.getByRole('dialog').getByRole('button',{name:await label('diagnosticSettings.DiagnosticSettings17'),exact:true}).click();await page.waitForFunction(()=>window.exports.length===2);assert.equal(await page.evaluate(()=>window.exports[1].selection.includeDetails),true);
 assert.match(await page.evaluate(()=>window.exports[1].path),/-detailed\.zip$/);await page.getByText(await label('diagnostics.export.privateSaved'),{exact:true}).waitFor();
 await page.evaluate(async()=>{(await import('/src/diagnostics/collection.ts')).diagnosticCollection.stop('manual');window.holdExport=true});
 await page.waitForFunction(()=>document.querySelector('.diagnostic-collection-status')?.textContent==='收集已结束');
 await page.waitForFunction(()=>document.querySelector('.diagnostic-collection-status')?.textContent==='');
 assert.equal((await page.locator('.diagnostic-export-row').boundingBox()).y,exportBefore.y);
 await choose('diagnostics.capture.recent');await (await button('diagnosticSettings.DiagnosticSettings17')).click();await page.waitForFunction(()=>!!window.finishExport);assert.equal(await page.getByRole('combobox').isDisabled(),true);assert.equal(await(await button('diagnosticSettings.DiagnosticSettings20')).isDisabled(),true);await page.evaluate(()=>window.finishExport());
 assert.deepEqual(errors,[]);console.log('PASS: four languages, 240/320/400 widths, directory, select before export, confirmation, details consent and busy state');
}finally{await browser.close();await server.close()}
