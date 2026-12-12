import test from 'node:test';
import assert from 'node:assert/strict';
import { translateText } from '../src/translation/providers.ts';
import { DEFAULT_TRANSLATION_SETTINGS, protectTranslationTokens, translationText, translationKey, detectTranslationLanguage, createTranslationCache, retainTranslationResults, translationDisplay } from '../src/translation/model.ts';
import { MsgType } from '../src/protocol/eventTypeCodes.ts';
import { createTranslationQueue } from '../src/translation/queue.ts';
const libreLanguages=[{code:'en',targets:['ja','zh-Hans','zh-Hant']},{code:'ja',targets:['en','zh-Hans','zh-Hant']},{code:'zh-Hans',targets:['en','ja','zh-Hant']},{code:'zh-Hant',targets:['en','ja','zh-Hans']}];
const deepLLanguages=['en','zh','zh-Hans','zh-Hant','ja'].map(lang=>({lang,usable_as_source:true,usable_as_target:true,features:{glossary:{},style_rules:{},formality:{}}}));
const metadataTransport=transport=>request=>['deepl','libretranslate'].includes(request.provider)&&request.method==='GET'?Promise.resolve(request.provider==='deepl'?deepLLanguages:libreLanguages):transport(request);
const event = { id:'test', roomId:1, ts:1, msgType:MsgType.Danmu, text:'Hello world' };
test('only translatable chat and SC; preserve original event', () => {
  assert.equal(translationText(event), 'Hello world');
  assert.equal(translationText({...event, danmuDeleted:true}), '');
  assert.equal(translationText({...event,text:'[笑]',emotes:{'[笑]':{url:'test'}}}), '');
  assert.notEqual(translationKey(event,'en',DEFAULT_TRANSLATION_SETTINGS),translationKey(event,'ja',DEFAULT_TRANSLATION_SETTINGS));
  assert.equal(event.text,'Hello world');
});
test('protect mixed emotes, links and mentions', () => {
  const input = '你好[笑] @Orange https://example.com';
  const protectedText = protectTranslationTokens(input,['[笑]']);
  assert.equal(protectedText.restore(protectedText.text),input);
  assert.throws(()=>protectedText.restore('missing'),/tokens/);
});
test('provider requests and responses', async () => {
  for (const provider of ['mymemory','libretranslate','gemini','openai']) {
    const settings = {...DEFAULT_TRANSLATION_SETTINGS,source:'en',provider,endpoint:provider==='mymemory'?'':'https://example.com/v1',model:provider==='gemini'?'gemini-3.6-flash':'gpt-6-luna'};
    let request;
    const result = await translateText('Hello','ja',settings,metadataTransport(async value => {
      request=value;
      return {responseStatus:200,responseData:{translatedText:'こんにちは'},translatedText:'こんにちは',candidates:[{content:{parts:[{text:'こんにちは'}]}}],choices:[{message:{content:'こんにちは'}}]};
    }));
    assert.equal(result,'こんにちは');
    assert.equal(request.provider,provider);
    assert.ok(!JSON.stringify(request).includes('api_key'));
  }
});
test('quota, empty response and request limit are actionable', async () => {
  await assert.rejects(translateText('a','ja',{...DEFAULT_TRANSLATION_SETTINGS,source:'en'},async()=>({responseStatus:429})),/quota/);
  await assert.rejects(translateText('a','ja',{...DEFAULT_TRANSLATION_SETTINGS,source:'en'},async()=>({responseStatus:200})),/empty/);
  await assert.rejects(translateText('中'.repeat(170),'ja',{...DEFAULT_TRANSLATION_SETTINGS,source:'zh-CN'},async()=>{throw Error('must not request')}),/tooLong/);
});
test('manual translation works while disabled; concurrent callers share a request', async () => {
  let calls=0, complete;
  const results=new Map();
  const queue=createTranslationQueue({ settings:()=>DEFAULT_TRANSLATION_SETTINGS,cached:key=>results.get(key),save:value=>results.set(value.key,value),status:()=>{},translate:()=>{calls++;return new Promise(resolve=>complete=resolve)} });
  assert.equal(await queue.request(event,'ja'),undefined);
  const first=queue.request(event,'ja',true), second=queue.request(event,'ja',true);
  assert.equal(first,second); assert.equal(calls,1);
  complete('こんにちは'); await first;
  assert.equal((await queue.request(event,'ja',true)).text,'こんにちは');assert.equal(calls,1);
});
test('withdrawn messages and obsolete configuration do not accept late results', async () => {
  let settings={...DEFAULT_TRANSLATION_SETTINGS,enabled:true}, complete, saved=0;
  const queue=createTranslationQueue({ settings:()=>settings,cached:()=>undefined,save:()=>saved++,status:()=>{},translate:()=>new Promise(resolve=>complete=resolve) });
  const pending=queue.request(event,'ja');queue.remove(event);complete('こんにちは');await pending;assert.equal(saved,0);
  const second=queue.request({...event,id:'second'},'ja');settings={...settings,prompt:'new'};complete('こんにちは');await second;assert.equal(saved,0);
});


test('mixed languages are not skipped and shared windows follow their target', () => {
  assert.equal(detectTranslationLanguage('你好 hello'), undefined);
  assert.equal(detectTranslationLanguage('__KEEP_0__ こんにちは'), 'ja');
  const settings={...DEFAULT_TRANSLATION_SETTINGS,outputs:{display:{language:'ja',mode:'translated'},gift:{language:'en',mode:'original'}}};
  assert.deepEqual(translationDisplay(settings,'gift'),{language:settings.target,mode:'translated'});
  assert.deepEqual(translationDisplay({...settings,separateWindows:true},'gift'),{language:settings.target,mode:'translated'});
});

test('SC deletion control cancels in-flight translation and prevents retries', async () => {
  let complete, saved=0, calls=0;
  const queue=createTranslationQueue({settings:()=>({...DEFAULT_TRANSLATION_SETTINGS,enabled:true}),cached:()=>undefined,save:()=>saved++,status:()=>{},translate:()=>{calls++;return new Promise(resolve=>complete=resolve)}});
  const pending=queue.request(event,'ja');
  queue.removeIds(event.roomId,[event.id]); complete('こんにちは'); await pending;
  assert.equal(saved,0);assert.equal(await queue.request(event,'ja',true),undefined);assert.equal(calls,1);
});

test('cache retains newest entries within count and storage bounds', () => {
  const results=Object.fromEntries(Array.from({length:5100},(_,i)=>['key'+i,{text:'x',createdAt:i}]));
  const retained=retainTranslationResults(results);
  assert.equal(Object.keys(retained).length,5000);assert.equal(retained.key0,undefined);assert.ok(retained.key5099);
  const large=retainTranslationResults({first:{text:'a'.repeat(2100000)},second:{text:'b'.repeat(2100000)}});
  assert.deepEqual(Object.keys(large),['second']);
});

test('刷新单条译文只重新计算该条长度，超限时同步淘汰最早记录', () => {
  let reads = 0;
  const cache = createTranslationCache({a:{get text(){ reads++;return 'a'.repeat(2000000); }},b:{text:'b'.repeat(10000)}});
  const old = cache.results;
  cache.put({key:'b',text:'b'});
  const delta = cache.put({key:'c',text:'c'.repeat(1999000)});
  assert.equal(reads,1);
  assert.deepEqual(delta.removed,[]);
  assert.equal(old.b.text.length,10000);
  assert.deepEqual(cache.put({key:'d',text:'d'.repeat(2000)}).removed,['a']);
  assert.deepEqual(Object.keys(cache.results),['b','c','d']);
});

test('automatic backlog is bounded, expired jobs are skipped and quota pauses requests', async () => {
  let clock=0,calls=0,lastError;const releases=[];
  const queue=createTranslationQueue({settings:()=>({...DEFAULT_TRANSLATION_SETTINGS,enabled:true}),cached:()=>undefined,save:()=>{},status:(_pending,error)=>{if(error)lastError=error;},now:()=>clock,translate:()=>{calls++;return new Promise(resolve=>releases.push(resolve));}});
  const tasks=Array.from({length:103},(_,i)=>queue.request({...event,id:'burst'+i,text:'Hello world '+i},'ja'));
  assert.equal(calls,2);assert.equal(lastError,'queueFull');assert.equal(await tasks.at(-1),undefined);
  clock=31000;releases.forEach(resolve=>resolve('translated'));await Promise.all(tasks);assert.equal(calls,2);
  let attempts=0;const limited=createTranslationQueue({settings:()=>({...DEFAULT_TRANSLATION_SETTINGS,enabled:true}),cached:()=>undefined,save:()=>{},status:()=>{},now:()=>clock,translate:async()=>{attempts++;throw Error('quota');}});
  await limited.request(event,'ja');await limited.request({...event,id:'next'},'ja');assert.equal(attempts,1);
  clock+=60001;await limited.request({...event,id:'retry'},'ja');assert.equal(attempts,2);
});

test('API authentication and network failures keep their actionable error codes', async () => {
  for(const provider of ['libretranslate','gemini','openai'])for(const code of ['credentials','timeout','network','quota']){
    const settings={...DEFAULT_TRANSLATION_SETTINGS,provider,endpoint:'https://example.com/v1',model:provider==='gemini'?'gemini-3.6-flash':'gpt-6-luna'};
    await assert.rejects(translateText('Hello','ja',settings,metadataTransport(async()=>{throw Error(code);})),error=>error.message===code);
  }
});


test('dedicated APIs use their own terminology and response fields', async () => {
 const cases = {
  deepl: {translations:[{text:'译文'}]}, google:{data:{translations:[{translatedText:'译文'}]}},
  microsoft:[{translations:[{text:'译文'}]}], baidu:{trans_result:[{dst:'译文'}]},
  youdao:{errorCode:'0',translation:['译文']}, caiyun:{target:['译文']},
  claude:{content:[{type:'text',text:'译文'}]}, http:{result:{text:'译文'}}
 };
 for(const [provider,response] of Object.entries(cases)) {
  let sent;
  const settings={...DEFAULT_TRANSLATION_SETTINGS,provider,endpoint:'https://example.com',model:provider==='claude'?'claude-haiku-5-5':'model',options:{appId:'demo',responsePath:'result.text',requestTemplate:'{"text":"{{text}}","to":"{{target}}"}'}};
  assert.equal(await translateText('Hello','zh-CN',settings,metadataTransport(async request=>{sent=request;return response})),'译文',provider);
  assert.equal(sent.provider,provider);
 }
});
test('LibreTranslate receives an actual glossary object',async()=>{
 await translateText('Hello','ja',{...DEFAULT_TRANSLATION_SETTINGS,provider:'libretranslate',endpoint:'http://localhost:5000',glossary:'Hello = こんにちは'},metadataTransport(async request=>{
  assert.deepEqual(request.body.glossary,{Hello:'こんにちは'});return {translatedText:'こんにちは'};
 }));
});

test('API language codes and advanced glossary parameters match the service',async()=>{
 await translateText('Hello','zh-TW',{...DEFAULT_TRANSLATION_SETTINGS,provider:'deepl',source:'zh-CN',options:{glossaryId:'terms',styleId:'style',formality:'defaultTone',quality:'defaultModel'}},metadataTransport(async request=>{
  assert.equal(request.body.target_lang,'ZH-HANT');assert.equal(request.body.source_lang,'ZH');assert.equal(request.body.glossary_id,'terms');assert.equal(request.body.style_id,'style');assert.equal(request.body.formality,undefined);assert.equal(request.body.model_type,undefined);return {translations:[{text:'你好'}]};
 }));
 await translateText('Hello','ja',{...DEFAULT_TRANSLATION_SETTINGS,provider:'google',source:'en',options:{edition:'advanced',project:'demo',region:'us-central1',glossaryId:'terms'}},async request=>{
  assert.match(request.url,/v3\/projects\/demo\/locations\/us-central1:translateText$/);assert.equal(request.body.mimeType,'text/plain');assert.equal(request.body.glossaryConfig.glossary,'projects/demo/locations/us-central1/glossaries/terms');return {glossaryTranslations:[{translatedText:'こんにちは'}]};
 });
 await translateText('你好','ja',{...DEFAULT_TRANSLATION_SETTINGS,provider:'microsoft',glossary:'你好 = こんにちは',options:{useGlossary:true}},async request=>{assert.equal(request.body[0].Text.includes('mstrans:dictionary'),false);return [{translations:[{text:'こんにちは'}]}]});
 await translateText('Hello','zh-TW',{...DEFAULT_TRANSLATION_SETTINGS,provider:'caiyun'},async request=>{assert.equal(request.body.trans_type,'auto2zh-Hant');return {target:['你好']}});
});
test('custom HTTP substitutes JSON values safely and extracts arrays',async()=>{
 const input='Hello "world"\nnext';
 assert.equal(await translateText(input,'ja',{...DEFAULT_TRANSLATION_SETTINGS,provider:'http',endpoint:'http://localhost:9000',options:{requestTemplate:'{"q":"{{text}}","target":"{{target}}"}',responsePath:'data.0.text'}},async request=>{assert.equal(request.body.q,input);assert.equal(request.body.target,'ja');return {data:[{text:'こんにちは'}]}}),'こんにちは');
});
