import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:15389},optimizeDeps:{entries:['tests/fixtures/danmakuTranslation.html'],include:['react','react-dom/client'],noDiscovery:false},logLevel:'error'});
await server.listen();const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('http://127.0.0.1:15389/tests/fixtures/danmakuTranslation.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.getByRole('heading',{name:'事件翻译',exact:true}).waitFor({timeout:30000});
 const result=await page.evaluate(async()=>{
  const {useTranslation,translatedPresentation}=await import('/src/translation/store.ts');
  const {DEFAULT_TRANSLATION_SETTINGS,translationKey}=await import('/src/translation/model.ts');
  const {MsgType}=await import('/src/protocol/types.ts');
  const resource = name => performance.getEntriesByType('resource').map(r=>r.name).find(url=>url.includes('/'+name+'.js?')); const react=await import(resource('react')),client=await import(resource('react-dom_client')); const createElement=react.createElement ?? react.default.createElement, createRoot=client.createRoot ?? client.default.createRoot;
  const {TranslationNotice}=await import('/src/translation/TranslationPanel.tsx');
  const event={id:'local-test',roomId:1,ts:1,msgType:MsgType.Danmu,text:'咱们每天播十一个小时肯定啊'};
  const settings={...DEFAULT_TRANSLATION_SETTINGS,source:'zh-CN',target:'ja',enabled:true,outputs:{...DEFAULT_TRANSLATION_SETTINGS.outputs,main:{language:'ja',mode:'translated'}}};
  const key=translationKey(event,'ja',settings),cached={key,eventKey:'test',source:event.text,target:'ja',text:'We will stream for eleven hours every day, thank you!',createdAt:1};
  useTranslation.setState({settings,results:{[key]:cached},error:'resultLanguage'});
  const outputs=['main','display','obs','review'].map(output=>translatedPresentation(event,output).text);
  const root=document.createElement('div');root.id='result-notice';document.body.append(root);createRoot(root).render(createElement(TranslationNotice,{onSettings:()=>{}}));
  return {outputs,original:event.text};
 });
 assert(result.outputs.every(t=>t===result.original));
 await page.locator('#root').getByRole('alert').filter({hasText:'部分译文与目标语言不符'}).waitFor();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 assert.equal(await page.locator('#result-notice').getByRole('alert').count(),0,'Translation result failures must not add a scene banner');
 assert.equal(errors.length,0);console.log(JSON.stringify({passed:true,outputs:4,paidRequests:0,sceneBanner:false}));
} finally {await browser.close();await server.close();}
