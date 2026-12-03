import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareDebugMediaResources} from '../src/debug/debugMediaPreparation.ts';
import {createDebugEventConfig} from '../src/debug/debugModel.ts';
const emoji={unique:'emoji',text:'[笑]',url:'https://x/emoji',width:20,height:20,textual:true};
const sticker={...emoji,unique:'large',url:'https://x/large',text:'大表情',textual:false};
const load=async()=>[{emoticons:[emoji,sticker]}];
test('图文只接受emoji，大表情只接受非emoji；旧URL匹配时补全正式资料且不改原配置',async()=>{
 const events=['mixedText','emoticon'].map((type,i)=>({...createDebugEventConfig(type,type),id:String(i),data:{media:[{id:'m',url:i?sticker.url:emoji.url,name:'旧名',weight:100}]}}));
 const config={events};const result=await prepareDebugMediaResources(config,['0','1'],load);
 assert.deepEqual(result.issues,[]);assert.equal(result.config.events[0].data.media[0].unique,'emoji');assert.equal(config.events[0].data.media[0].name,'旧名');
 for(const event of events)event.data.media[0].url=event.type==='mixedText'?sticker.url:emoji.url;
 assert.equal((await prepareDebugMediaResources(config,['0','1'],load)).issues.length,2);
});
test('未知素材或读取失败明确阻止发送，不生成替代图片',async()=>{
 const e={...createDebugEventConfig('emoticon','大表情'),data:{media:[{url:'https://missing',weight:100}]}};
 assert.equal((await prepareDebugMediaResources({events:[e]},[e.id],load)).issues[0].key,'debugPanel.mediaMismatch');
 assert.equal((await prepareDebugMediaResources({events:[e]},[e.id],async()=>{throw Error()})).issues[0].key,'debugPanel.mediaLoadFailed');
});
