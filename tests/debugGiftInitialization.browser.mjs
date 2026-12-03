import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';

test('旧安排先准备礼物再显示带配置名的错误，点击可进入对应编辑页',async()=>{
 const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import React from 'react';import{createRoot}from'react-dom/client';
 import{DebugPanel}from'./src/debug/DebugPanel';import{emptyDebugRuntimeState}from'./src/debug/debugControlProtocol';
 import{createDefaultDebugLibrary,collectDebugRequirements}from'./src/debug/debugLibrary';
 import{prepareDebugGiftResources}from'./src/debug/debugGiftPreparation';
 const library=createDefaultDebugLibrary(),config=library.configs[0],preset=library.presets[0];
 preset.steps[0].events.push({id:'gift-row',eventId:'debug-gift',count:2,weight:20},{id:'blind-row',eventId:'debug-blind',count:1,weight:10});preset.requirements=collectDebugRequirements(config,preset);
 localStorage.setItem('bb-colive-debug-configs',JSON.stringify({items:library.configs,selectedId:config.id}));localStorage.setItem('bb-colive-debug-presets',JSON.stringify({items:library.presets,selectedId:preset.id}));
 window.before=Object.fromEntries(Object.entries(localStorage));window.commands=[];
 createRoot(document.getElementById('root')).render(<DebugPanel state={{...emptyDebugRuntimeState(),connected:true}} onCommand={async command=>{
   window.commands.push(command.type);
   if(command.type!=='start')return;
   const result=await prepareDebugGiftResources(command.config,command.preset.steps.flatMap(s=>s.events.map(e=>e.eventId)),{catalog:async()=>[{id:31207,name:'粉丝团灯牌',coin_type:'gold',price:1000}],pool:async()=>{throw Error('not used')}});
   window.prepared=result.config;
   if(result.issues.length)throw Object.assign(new Error('配置未完成'),{issues:result.issues,config:result.config});
   return {id:'reply',issues:[],config:result.config};
 }}/>);`},bundle:true,write:false,outdir:'virtual',format:'iife',alias:{'@':process.cwd()+'/src'},define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}','__DANMU_BUILD_ID__':'"test"'}});
 const b=await chromium.launch({headless:true});
 try{
  const p=await b.newPage();await p.route('https://debug.test/',r=>r.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));await p.goto('https://debug.test/');await p.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith('.js')).text});
  await p.getByRole('button',{name:'开始测试',exact:true}).click({timeout:5000});
  await p.waitForFunction(()=>window.commands.includes('start'));
  const issue=p.getByRole('button',{name:'盲盒连送：请先选择盲盒。',exact:true});await issue.waitFor();assert.equal(await issue.count(),1);
  assert.equal(await p.evaluate(()=>window.prepared.events.find(e=>e.id==='debug-gift').data.gifts[0].giftId),31207);
  await issue.click();await p.getByRole('button',{name:'返回事件配置',exact:true}).waitFor();
  assert.equal(await p.locator('[data-debug-field="event-name"] input').inputValue(),'盲盒连送');
  assert.equal(await p.evaluate(()=>localStorage.getItem('bb-colive-debug-presets')===window.before['bb-colive-debug-presets']),true);
 }finally{await b.close();}
});
