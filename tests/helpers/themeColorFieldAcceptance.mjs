import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';

export async function verifyThemeColorField() {
  const source = `import React from 'react';import{createRoot}from'react-dom/client';import{ThemeColorField}from'./src/components/ThemeColorField';
    window.colorChanges=[];createRoot(document.getElementById('root')).render(<><div id="anchor" style={{position:'absolute',left:400,top:600}}><ThemeColorField label="表面颜色" value="#ffffff" onChange={v=>window.colorChanges.push(v)}/></div><h2 id="blank" style={{position:'fixed',left:10,top:10}}>空白标题</h2><button id="outside" style={{position:'fixed',left:10,bottom:10}}>外部按钮</button></>);`;
  const result=await build({stdin:{contents:source,loader:'tsx',resolveDir:process.cwd()},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  const css=readFileSync('src/components/nativeThemeEditor.css','utf8');
  const server=createServer((req,res)=>{
    res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/style.css'?'text/css':'text/html');
    res.end(req.url==='/app.js'?result.outputFiles[0].text:req.url==='/style.css'?css:'<html><head><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser=await chromium.launch({headless:true});
    const page=await browser.newPage({viewport:{width:960,height:720}});page.setDefaultTimeout(6000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const trigger=page.getByRole('button',{name:'表面颜色',exact:true});
    const panel=page.getByRole('dialog',{name:'表面颜色面板',exact:true});
    const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const open=async()=>{await trigger.click();await panel.waitFor();await frames();};
    await open();
    const upper=await panel.boundingBox(),anchor=await trigger.boundingBox();
    assert.ok(upper.y+upper.height<=anchor.y-5,'底部色板应完整位于触发器上方');
    await panel.locator('input').first().focus();await page.locator('#blank').click();await panel.waitFor({state:'detached'});await frames();
    assert.equal(await trigger.evaluate(e=>document.activeElement===e),true,'点击空白关闭后返回触发焦点');
    await open();await panel.locator('input').first().focus();await page.locator('#outside').click();await panel.waitFor({state:'detached'});await frames();
    assert.equal(await page.locator('#outside').evaluate(e=>document.activeElement===e),true,'点击其他按钮时保留该按钮焦点');
    await open();await page.keyboard.press('Escape');await panel.waitFor({state:'detached'});
    assert.equal(await trigger.evaluate(e=>document.activeElement===e),true);
    await page.locator('#anchor').evaluate(e=>e.style.top='60px');await open();
    const lower=await panel.boundingBox(),topAnchor=await trigger.boundingBox();
    assert.ok(lower.y>=topAnchor.y+topAnchor.height+5,'顶部色板应位于触发器下方');
    await page.setViewportSize({width:600,height:320});await page.locator('#anchor').evaluate(e=>{e.style.top='150px';e.style.left='520px'});await page.evaluate(()=>window.dispatchEvent(new Event('resize')));await frames();
    const limited=await panel.boundingBox(),middle=await trigger.boundingBox();
    assert.ok(limited.x>=5&&limited.x+limited.width<=595&&limited.y>=5&&limited.y+limited.height<=315,'窄窗口色板不能越界');
    assert.ok(limited.y+limited.height<=middle.y-5||limited.y>=middle.y+middle.height+5,'限高后不能覆盖触发器');
    assert.equal(await panel.evaluate(e=>getComputedStyle(e).overflowY),'auto');
    await page.setViewportSize({width:960,height:720});await page.locator('#anchor').evaluate(e=>{e.style.top='600px';e.style.left='400px'});await page.evaluate(()=>window.dispatchEvent(new Event('resize')));await frames();
    const restored=await panel.boundingBox();assert.ok(restored.height>limited.height,'恢复窗口后色板应恢复完整高度');
    assert.deepEqual(await page.evaluate(()=>window.colorChanges),[]);assert.deepEqual(errors,[]);
  } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
