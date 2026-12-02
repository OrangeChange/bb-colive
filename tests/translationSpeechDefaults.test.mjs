import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';

test('默认译文播报，关闭自动翻译或没有完成译文时使用原文',async()=>{
 const vite=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,watch:null},logLevel:'silent'});
 try{
  const model=await vite.ssrLoadModule('/src/translation/model.ts');
  const {useTranslation}=await vite.ssrLoadModule('/src/translation/store.ts');
  const {translateVoiceEvent}=await vite.ssrLoadModule('/src/translation/runtime.ts');
  const fields=await vite.ssrLoadModule('/src/translation/eventFields.ts');
  assert.equal(model.DEFAULT_TRANSLATION_SETTINGS.speech,'translated');
  const event={id:'speech-default',roomId:1,ts:1,msgType:0,text:'你好'};
  const settings={...model.DEFAULT_TRANSLATION_SETTINGS,enabled:true,target:'en',autoEvents:{chat:false,paid:false}};
  const key=model.translationKey(event,'en',settings);
  const result={key,eventKey:model.translationEventKey(event),source:'你好',target:'en',text:'Hello',createdAt:Date.now()};
  useTranslation.setState({settings:{...settings,enabled:false},results:{[key]:result}});
  assert.equal(await translateVoiceEvent(event),event,'自动翻译关闭，即使有缓存也读原文');
  useTranslation.setState({settings:{...settings,speech:'original'},results:{[key]:result}});
  assert.equal(await translateVoiceEvent(event),event,'保留原文选择');
  useTranslation.setState({settings,results:{}});
  assert.equal(await translateVoiceEvent(event),event,'没有译文直接读原文');
  assert.equal(useTranslation.getState().pending,0);
  useTranslation.setState({results:{[key]:result}});
  const translated=await translateVoiceEvent(event);assert.equal(translated.text,'Hello');assert.equal(translated.voiceLanguage,'en');
  const gift={id:'speech-gift',roomId:1,ts:1,msgType:1,gift:{name:'礼物',count:2,totalRmb:2}};
  const marker=fields.eventTranslationMarkerKey(gift,'en',settings);
  useTranslation.setState({settings,results:{[marker]:{...result,key:marker,text:''}}});
  assert.equal(await translateVoiceEvent(gift),gift,'部分字段未翻译时不混用');
  const cache={[marker]:{...result,key:marker,text:''}};
  for(const field of fields.eventTranslationFields(gift)){const input=fields.fieldEvent(gift,field),id=model.translationKey(input,'en',settings);cache[id]={...result,key:id,eventKey:model.translationEventKey(input),source:model.translationText(input),text:'Gift'};}
  useTranslation.setState({results:cache});assert.equal((await translateVoiceEvent(gift)).voiceLanguage,'en');
 }finally{await vite.close()}
});
