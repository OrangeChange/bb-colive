import test from 'node:test';
import assert from 'node:assert/strict';
import {createDefaultDebugLibrary} from '../src/debug/debugLibrary.ts';
import {validateDebugRun,debugIssueMessage} from '../src/debug/debugRunValidation.ts';
import {initializeDefaultDebugGifts,mergePreparedDebugConfig} from '../src/debug/debugGiftResources.ts';
import {prepareDebugGiftResources} from '../src/debug/debugGiftPreparation.ts';
const catalog=[{id:31207,name:'粉丝团灯牌',coin_type:'gold',price:1000,img_basic:'https://example.com/light.png'}];

test('新建默认安排只发送就绪事件',()=>{
 const l=createDefaultDebugLibrary();for(const preset of l.presets)assert.deepEqual(validateDebugRun(l.configs[0],preset),[],preset.name);
});
test('真实灯牌初始化不修改已有礼物、盲盒、正文和原配置',()=>{
 const c=createDefaultDebugLibrary().configs[0],before=structuredClone(c),next=initializeDefaultDebugGifts(c,catalog);
 assert.deepEqual(c,before);const gift=next.events.find(e=>e.id==='debug-gift');assert.equal(gift.data.gifts[0].giftId,31207);assert.equal(gift.data.gifts[0].price,1);
 assert.deepEqual(next.events.find(e=>e.id==='debug-blind'),c.events.find(e=>e.id==='debug-blind'));
 assert.deepEqual(initializeDefaultDebugGifts(next,catalog),next);
});
test('资源准备后的配置可校验通过，返回资源时保留期间发生的编辑',async()=>{
 const c=createDefaultDebugLibrary().configs[0],preset={...createDefaultDebugLibrary().presets[0],steps:[{...createDefaultDebugLibrary().presets[0].steps[0],events:[{id:'gift-row',eventId:'debug-gift',count:1,weight:100}]}]};
 const prepared=await prepareDebugGiftResources(c,['debug-gift'],{catalog:async()=>catalog,pool:async()=>{throw Error('not used')}});
 assert.deepEqual(prepared.issues,[]);assert.deepEqual(validateDebugRun(prepared.config,preset),[]);
 const edited=structuredClone(c);edited.events.find(e=>e.id==='debug-gift').name='我的礼物';edited.events.find(e=>e.type==='chat').data.text='未保存的正文';
 const merged=mergePreparedDebugConfig(edited,c,prepared.config);assert.equal(merged.events.find(e=>e.id==='debug-gift').name,'我的礼物');assert.equal(merged.events.find(e=>e.type==='chat').data.text,'未保存的正文');assert.equal(merged.events.find(e=>e.id==='debug-gift').data.gifts[0].giftId,31207);
 const changed=structuredClone(c);changed.events.find(e=>e.id==='debug-gift').data.gifts=[{giftId:999,name:'我的选择'}];assert.deepEqual(mergePreparedDebugConfig(changed,c,prepared.config),changed);
});
test('错误指出具体配置，未选择盲盒不误报价格数量',()=>{
 const l=createDefaultDebugLibrary(),c=l.configs[0],preset={...l.presets[0],steps:[{...l.presets[0].steps[0],events:[{eventId:'debug-blind',count:1,weight:1}]}]};
 const issue=validateDebugRun(c,preset)[0];assert.equal(issue.key,'debugPanel.issue.blindSelectionRequired');assert(debugIssueMessage(issue,c,preset).includes('盲盒连送'));
});
