import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {build} from 'esbuild';

test('连续编辑只写最新草稿，切换、结束及丢弃均不遗留旧写入', async () => {
  const out = await build({stdin:{contents:`import {drafts,flushThemeDrafts} from './src/themes/themeDraftStore.ts';
    window.store=drafts(); window.flush=flushThemeDrafts;`,resolveDir:process.cwd()},bundle:true,write:false,logLevel:'error'});
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const page = await browser.newPage();
    await page.route('http://localhost/**', route => route.fulfill({contentType:'text/html',body:'<!doctype html><html></html>'}));
    await page.goto('http://localhost/');
    await page.addScriptTag({content:out.outputFiles[0].text});
    const result = await page.evaluate(async () => {
      const put = IDBObjectStore.prototype.put;
      const saved = [];
      IDBObjectStore.prototype.put = function(draft) {
        saved.push([draft.themeId,draft.customCssDraft]);
        return put.call(this,draft);
      };
      const session = {themeId:'one',dirty:true,assetChanges:{icon:new Uint8Array([2])}};
      for(let i=0;i<100;i++){
        session.customCssDraft=String(i);
        store.schedule(session);
      }
      const second = {...session,themeId:'two',customCssDraft:'latest'};
      store.schedule(second);
      await window.flush();
      const onClose = saved.slice();
      second.customCssDraft='discard';
      store.schedule(second);
      await store.remove('two');
      session.customCssDraft='after';
      await store.schedule(session);
      return {onClose,rows:(await store.list()).map(d=>[d.themeId,d.customCssDraft,d.assetChanges.icon[0]])};
    });
    assert.deepEqual(result,{onClose:[['one','99'],['two','latest']],rows:[['one','after',2]]});
  } finally { await browser.close(); }
});
