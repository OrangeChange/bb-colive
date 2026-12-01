import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const base=process.env.UI_TEST_BASE_URL??'http://127.0.0.1:1438',output=process.env.UI_TEST_OUTPUT??'artifacts/translation';
await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1100,height:1100}}),errors=[];
await page.addInitScript(()=>{performance.setResourceTimingBufferSize(20000);window.testModule=name=>import(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes(name)).at(-1)||name);});
page.on('pageerror',e=>errors.push(e.message));
await page.goto(`${base}/tests/fixtures/nativeLayoutRepair.html`);
await page.waitForFunction(()=>window.setNativeLayoutCase);
await page.evaluate(async()=>{
 const {useTranslation}=await window.testModule('/src/translation/store.ts');
 const {translationKey,translationEventKey}=await window.testModule('/src/translation/model.ts');
 const {getNativeEventSample}=await import('/tests/fixtures/nativeEventSamples.ts');
 const settings={...useTranslation.getState().settings,target:'en'},results={};
 for(const name of ['text','sc']){const e=getNativeEventSample(name),key=translationKey(e,'en',settings);results[key]={key,eventKey:translationEventKey(e),source:e.text??e.sc.message,target:'en',text:name==='text'?'Thank you for the lovely stream!':'I really enjoyed this song. Thank you!',createdAt:Date.now()};}
 useTranslation.setState({settings,results});
});
for(const theme of ['default','card','bubble','outline','orange'])for(const narrow of [false,true])for(const dark of [false,true]){
 await page.evaluate(({theme,narrow,dark})=>window.setNativeLayoutCase({theme,target:'live',width:narrow?260:420,baseSize:narrow?24:16,dark,avatar:true,baseSizeCase:true,sampleKeys:['text','sc'],timestamp:true}),{theme,narrow,dark});
 await page.waitForTimeout(100);
 assert.equal(await page.locator('.event .translation').count(),2);
 const width=await page.locator('.fixture-surface').evaluate(el=>el.scrollWidth);
 await page.evaluate(async()=>{const {useTranslation}=await window.testModule('/src/translation/store.ts');window.savedTranslationResults=useTranslation.getState().results;useTranslation.setState({results:{}});});
 await page.waitForTimeout(50);
 const baseline=await page.locator('.fixture-surface').evaluate(el=>el.scrollWidth);
 assert.ok(width<=baseline+1,`${theme} ${narrow} ${dark}: ${width} > ${baseline}`);
 await page.evaluate(async()=>{const {useTranslation}=await window.testModule('/src/translation/store.ts');useTranslation.setState({results:window.savedTranslationResults});});
 await page.waitForTimeout(50);
 await page.locator('.fixture-surface').screenshot({path:`${output}/native-${theme}-${narrow?'narrow':'normal'}-${dark?'dark':'light'}.png`});
}
await page.evaluate(async()=>{const {useTranslation}=await window.testModule('/src/translation/store.ts');useTranslation.setState(s=>({settings:{...s.settings,outputs:{main:{language:'en',mode:'translated'}}}}));});
assert.equal(await page.locator('.event.translation-only').count(),2);
assert.equal(await page.locator('.event.translation-only > .message:visible').count(),0);
await page.evaluate(()=>window.setNativeLayoutCase({theme:'default',target:'review',width:260,baseSize:24,dark:false,avatar:true,baseSizeCase:true,sampleKeys:['text','sc']}));
await page.waitForTimeout(100);assert.equal(await page.locator('.event .translation').count(),2);
await page.evaluate(async()=>{
 const {useTranslation}=await window.testModule('/src/translation/store.ts');const {translationKey,translationEventKey}=await window.testModule('/src/translation/model.ts');const {getNativeEventSample}=await import('/tests/fixtures/nativeEventSamples.ts');
 const changes={text:'Hello [笑]',emotes:{'[笑]':{url:'/media/style-preview-small-emote.png'}},replyTo:{uid:'reply',uname:'Orange'}};
 const e={...getNativeEventSample('text'),...changes},settings={...useTranslation.getState().settings,outputs:{main:{language:'en',mode:'translated'}}},key=translationKey(e,'en',settings);
 useTranslation.setState({settings,results:{[key]:{key,eventKey:translationEventKey(e),source:e.text,target:'en',text:'Thank you [笑]',createdAt:Date.now()}}});
 window.setNativeLayoutCase({theme:'default',target:'live',width:260,baseSize:24,dark:false,avatar:true,baseSizeCase:true,sampleKeys:['text'],eventChanges:changes});
});
await page.waitForTimeout(150);assert.equal(await page.locator('.translation img').count(),1);assert.match(await page.locator('.translation').innerText(),/@Orange/);
await page.locator('.fixture-surface').screenshot({path:`${output}/native-mixed-reply.png`});
await page.goto(`${base}/tests/fixtures/compatiblePublicFeatures.html`);
await page.waitForFunction(()=>window.setCompatibleEvents);
await page.evaluate(()=>window.setCompatibleEvents([{id:'translate-chat',roomId:1,ts:1,msgType:0,text:'Hello everyone',user:{uid:'1',uname:'Test'}},{id:'translate-sc',roomId:1,ts:2,msgType:2,text:'Thanks!',sc:{message:'Thanks!',price:30,trans:'Platform translation'},user:{uid:'2',uname:'Test SC'}}]));
await page.waitForTimeout(3500);

await page.evaluate(async()=>{
 const {useTranslation}=await window.testModule('/src/translation/store.ts');const {translationKey,translationEventKey}=await window.testModule('/src/translation/model.ts');const settings={...useTranslation.getState().settings,target:'zh-CN'},results={};
 for(const e of window.compatibleEvents){const key=translationKey(e,'zh-CN',settings);results[key]={key,eventKey:translationEventKey(e),source:e.text,target:'zh-CN',text:e.msgType===0?'大家好':'谢谢支持',createdAt:Date.now()};}useTranslation.setState({settings,results});
});
await page.waitForTimeout(2500);
for(const mode of ['blc','open','laplace']){const frame=await page.locator(`[data-mode="${mode}"] iframe`).elementHandle().then(e=>e.contentFrame());assert.match(await frame.locator('body').innerText(),/大家好/);assert.ok(!(await frame.locator('body').innerText()).includes('Platform translation'),mode);}
await page.screenshot({path:`${output}/compat.png`,fullPage:true});
await page.evaluate(async()=>{const {useTranslation}=await window.testModule('/src/translation/store.ts');useTranslation.setState(s=>({settings:{...s.settings,outputs:{main:{language:'zh-CN',mode:'translated'}}}}));});
await page.waitForTimeout(1500);
for(const mode of ['blc','open','laplace']){const frame=await page.locator(`[data-mode="${mode}"] iframe`).elementHandle().then(e=>e.contentFrame());const text=await frame.locator('body').innerText();assert.match(text,/大家好/);assert.ok(!text.includes('Hello everyone'),mode);}
assert.deepEqual(errors,[]);await browser.close();console.log('Native themes and compatible translation passed');
