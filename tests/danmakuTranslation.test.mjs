import test from 'node:test';
import assert from 'node:assert/strict';
import { translateText } from '../src/translation/providers.ts';
import { DEFAULT_TRANSLATION_SETTINGS, protectTranslationTokens, translationText, translationKey } from '../src/translation/model.ts';
import { MsgType } from '../src/protocol/eventTypeCodes.ts';
import { createTranslationQueue } from '../src/translation/queue.ts';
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
    const settings = {...DEFAULT_TRANSLATION_SETTINGS,provider,endpoint:provider==='mymemory'?'':'https://example.com/v1',model:'test-model'};
    let request;
    const result = await translateText('Hello','ja',settings,async value => {
      request=value;
      return {responseStatus:200,responseData:{translatedText:'こんにちは'},translatedText:'こんにちは',candidates:[{content:{parts:[{text:'こんにちは'}]}}],choices:[{message:{content:'こんにちは'}}]};
    });
    assert.equal(result,'こんにちは');
    assert.equal(request.provider,provider);
    assert.ok(!JSON.stringify(request).includes('api_key'));
  }
});
test('quota, empty response and request limit are actionable', async () => {
  await assert.rejects(translateText('a','ja',DEFAULT_TRANSLATION_SETTINGS,async()=>({responseStatus:429})),/quota/);
  await assert.rejects(translateText('a','ja',DEFAULT_TRANSLATION_SETTINGS,async()=>({responseStatus:200})),/empty/);
  await assert.rejects(translateText('中'.repeat(170),'ja',DEFAULT_TRANSLATION_SETTINGS,async()=>{throw Error('must not request')}),/tooLong/);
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
