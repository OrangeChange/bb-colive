import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();
 await page.goto(`${process.env.UI_TEST_BASE_URL??'http://127.0.0.1:1474'}/tests/fixtures/nativeLayoutRepair.html`,{waitUntil:'commit'});
 await page.waitForFunction(()=>window.setNativeLayoutCase,{},{timeout:120000});
 async function mode(value){await page.evaluate(async value=>{
  const {useTranslation}=await import('/src/translation/store.ts');
  const {translationKey,translationEventKey}=await import('/src/translation/model.ts');
  const {getNativeEventSample}=await import('/tests/fixtures/nativeEventSamples.ts');
  const settings={...useTranslation.getState().settings,target:'en',outputs:Object.fromEntries(['main','review','display','obs'].map(key=>[key,{language:'en',mode:value}]))},results={};
  for(const name of ['text','sc']){const e={...getNativeEventSample(name),text:'Short',...(name==='sc'?{sc:{...getNativeEventSample(name).sc,message:'Short'}}:{})},key=translationKey(e,'en',settings);results[key]={key,eventKey:translationEventKey(e),source:'Short',target:'en',text:'Hello',createdAt:Date.now()};}
  useTranslation.setState({settings,results});
 },value);await page.waitForTimeout(50)}
 for(const target of ['live','window','review'])for(const theme of ['default','card','bubble']){
  await page.evaluate(({target,theme})=>window.setNativeLayoutCase({target,theme,width:420,baseSize:16,avatar:true,sampleKeys:['text'],eventChanges:{text:'Short'}}),{target,theme});
  await mode('original');
  await page.evaluate(()=>document.fonts.ready);
  const geometry=()=>page.locator('.event .message').first().evaluate(e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,display:getComputedStyle(e).display}});
  const original=await geometry();
  await mode('translated');
  assert.equal(await page.locator('.event .message:visible').innerText(),'Hello',`${target}/${theme}`);
  const translated=await geometry();
  assert.equal(translated.display,original.display);
  assert(Math.abs(translated.x-original.x)<1&&Math.abs(translated.y-original.y)<4,`${target}/${theme} 正文位置`);
  assert.equal(await page.locator('.translation').count(),0);
  await mode('bilingual');
  assert.equal(await page.locator('.event .message:visible').innerText(),'Short');
  assert.equal(await page.locator('.translation').innerText(),'Hello');
  assert.equal(await page.locator('.translation').evaluate(e=>getComputedStyle(e).display),'block');
 }
 for(const output of ['display','obs'])for(const key of ['text','sc']){
  await page.evaluate(({output,key})=>{
   history.replaceState(null,'',output==='display'?'?window=display':location.pathname);
   if(output==='obs')document.documentElement.dataset.obsBrowser='true';else delete document.documentElement.dataset.obsBrowser;
   window.setNativeLayoutCase({target:'window',theme:'default',width:420,baseSize:16,avatar:true,sampleKeys:[key],eventChanges:{text:'Short',...(key==='sc'?{sc:{message:'Short',price:30}}:{})}});
  },{output,key});
  await mode('translated');
  assert.equal(await page.locator('.event .message:visible').innerText(),'Hello',output+'/'+key);
  assert.equal(await page.locator('.translation').count(),0);
  assert.equal(await page.locator('.event .message').getAttribute('lang'),'en');
 }
 await page.evaluate(()=>{
  delete document.documentElement.dataset.obsBrowser;
  history.replaceState(null,'',location.pathname);
  window.setNativeLayoutCase({target:'live',theme:'default',width:260,baseSize:16,avatar:true,sampleKeys:['text'],eventChanges:{text:'Short',emotes:{'[笑]':{url:'/media/style-preview-small-emote.png'}},replyTo:{uid:'reply',uname:'Orange'}}});
 });
 await mode('translated');
 await page.evaluate(async()=>{const {useTranslation}=await import('/src/translation/store.ts');useTranslation.setState(s=>({results:Object.fromEntries(Object.entries(s.results).map(([key,value])=>[key,{...value,text:'Hello [笑]'}]))}));});
 await page.waitForTimeout(50);
 assert.equal(await page.locator('.message img').count(),1);
 assert.match(await page.locator('.message').innerText(),/@Orange/);
 console.log('仅译文沿用原文位置，双语保留分行，回复和表情正常');
}finally{await browser.close()}
