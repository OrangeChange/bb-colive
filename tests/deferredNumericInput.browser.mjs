import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';

test('布局数值在回车或失焦后应用，编辑和取消不触发预览',async()=>{
 const bundle=await build({stdin:{contents:`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{ThemeNumberInput}from'./src/components/ThemeNumberInput';import{StylePreviewToolbar}from'./src/components/StylePreviewToolbar';window.commits=[];window.fontCommits=[];function App(){const[w,setW]=useState(542),[font,setFont]=useState(20);return <><StylePreviewToolbar eventOptions={[]} eventValues={[]} onEventsChange={()=>{}} scheme="light" motion="static" background="transparent" width={w} onSchemeChange={()=>{}} onMotionChange={()=>{}} onBackgroundChange={()=>{}} onWidthChange={v=>{window.commits.push(v);setW(v)}}/><div className="native-property-field"><div className="native-number-control"><ThemeNumberInput label="字号" value={font} min={12} max={64} onChange={v=>{window.fontCommits.push(v);setFont(v)}}/><span>px</span></div></div><button>完成</button></>};createRoot(document.getElementById('root')).render(<App/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,outdir:'virtual',format:'iife',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'}});
 const script=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text;
 const b=await chromium.launch({headless:true});
 try{
  const p=await b.newPage();await p.route('http://number.test/',r=>r.fulfill({contentType:'text/html',body:'<div id="root"></div>'}));await p.goto('http://number.test/');await p.addScriptTag({content:script});
  await p.addStyleTag({content:readFileSync('src/components/nativeThemeEditor.css','utf8')+'\n'+readFileSync('src/components/stylePreviewToolbar.css','utf8')});
  for(const viewportWidth of [460,320]){
   await p.setViewportSize({width:viewportWidth,height:600});
   const geometry=await p.locator('.native-preview-width input').evaluate(input=>{const style=getComputedStyle(input);return{width:input.getBoundingClientRect().width,border:style.borderLeftWidth,top:input.getBoundingClientRect().top,schemeTop:document.querySelector('.preview-scheme-toggle').getBoundingClientRect().top}});
   assert.equal(geometry.width,58,'预览宽度数值框保持58px');assert.equal(geometry.border,'0px','数值框不叠加内边框');assert.ok(Math.abs(geometry.top-geometry.schemeTop)<3,'数值框与明暗按钮保持同排');
  }
  const width=p.locator('.native-preview-width input');
  assert.equal(await width.getAttribute('type'),'number','提供原生上下步进按钮');
  await width.focus();const box=await width.boundingBox();
  await p.mouse.click(box.x+box.width-6,box.y+box.height*0.25);assert.equal(await width.inputValue(),'543','鼠标向上步进');assert.deepEqual(await p.evaluate(()=>window.commits),[]);
  await p.mouse.click(box.x+box.width-6,box.y+box.height*0.75);assert.equal(await width.inputValue(),'542','鼠标向下步进');assert.deepEqual(await p.evaluate(()=>window.commits),[]);
  await width.press('Escape');await width.fill('54');
  assert.deepEqual(await p.evaluate(()=>window.commits),[]);
  await width.fill('500');await width.press('Enter');assert.deepEqual(await p.evaluate(()=>window.commits),[500]);
  await width.fill('');await p.getByRole('button',{name:'完成',exact:true}).click();assert.equal(await width.inputValue(),'500');
  await width.fill('700');await width.press('Escape');assert.equal(await width.inputValue(),'500');assert.deepEqual(await p.evaluate(()=>window.commits),[500]);
  await width.fill('54');await p.getByRole('button',{name:'完成',exact:true}).click();assert.equal(await width.inputValue(),'160');
  const font=p.getByRole('spinbutton',{name:'字号',exact:true});assert.equal(await font.evaluate(input=>parseFloat(getComputedStyle(input).width)),96,'属性数值框保持紧凑宽度');await font.fill('2');await font.press('ArrowUp');assert.equal(await font.inputValue(),'3');assert.deepEqual(await p.evaluate(()=>window.fontCommits),[]);await font.press('Escape');assert.equal(await font.inputValue(),'20');await font.fill('24');await font.press('Enter');assert.equal(await font.inputValue(),'24');
 }finally{await b.close();}
});
