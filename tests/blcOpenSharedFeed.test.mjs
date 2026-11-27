import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { renderToStaticMarkup } from 'react-dom/server';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { MsgType } from '../src/protocol/eventTypeCodes.ts';
import { createElement } from 'react';
let vite, createOpenLiveSharedFeed, settings, BlcNicknameContext, createBlivechatSharedFeed, originalSettings;
before(async () => {
  vite = await createServer({configFile:false,root:fileURLToPath(new URL('..',import.meta.url)),cacheDir:tmpdir()+'/blc-shared-feed-ssr',server:{middlewareMode:true,watch:null},optimizeDeps:{include:[],noDiscovery:true},appType:'custom',logLevel:'silent'});
  ({createOpenLiveSharedFeed}=await vite.ssrLoadModule('/src/compat/openlive/OpenLiveSharedFeed.tsx'));
  ({DEFAULT_OPENLIVE_THEME_SETTINGS:settings}=await vite.ssrLoadModule('/src/compat/openlive/theme.ts'));
  ({BlcNicknameContext,createBlivechatSharedFeed}=await vite.ssrLoadModule('/src/compat/blivechat/BlivechatSharedFeed.tsx'));
  ({DEFAULT_BLIVECHAT_THEME_SETTINGS:originalSettings}=await vite.ssrLoadModule('/src/compat/blivechat/theme.ts'));
});
after(async () => { await vite?.close(); });
const user={uid:'1',uname:'观众',avatar:'/media/noface.gif'};
function renderer(patch={}) {
  return createOpenLiveSharedFeed({document:{mode:'blivechat-open',themeId:'check',settings:{...settings,...patch},styles:{baseCss:'',customCss:'',visualCss:''}},context:{target:'live',targetId:'live',roomId:'1',displayScale:1}},1);
}
function html(render,event) {return renderToStaticMarkup(render(event,{eventId:event.id,enableBilibiliVideoLinks:true,dispatch:()=>false,listPosition:{index:0,count:1}}));}
test('开放版礼物保留自己的内容和显示开关',()=>{
  const event={id:'gift',roomId:1,ts:1700000000000,msgType:MsgType.Gift,user,gift:{name:'小心心',count:3,price:100,total:300,totalRmb:.3,coinType:'gold'}};
  const render=renderer();
  assert.equal(render.listSurface,undefined);
  assert.equal(typeof render.feedBoundary,'function');
  assert.match(html(render,event),/投喂 小心心x3/);
  assert.match(html(render,event),/price-level="0.1"/);
  assert.match(html(render,{...event,gift:{...event.gift,coinType:'silver',totalRmb:0,total:0,price:0}}),/银瓜子礼物/);
  assert.doesNotMatch(html(renderer({showGiftInfo:false}),event),/投喂 小心心/);
});
test('开放版 SC 使用来源的 superchat 属性供花嫁主题选择头像',()=>{
  const event={id:'sc',roomId:1,ts:1700000000000,msgType:MsgType.SuperChat,user,sc:{price:30,message:'支持'}};
  assert.match(html(renderer(),event),/giftName="superchat"/);
  assert.equal(renderer().eventDecision({...event,scDeleted:true}), 'omit');
});

test('开放版金额按来源在100元以下保留至少一位小数',()=>{
  for(const [price,text] of [[2,'CN¥2.0'],[30,'CN¥30.0'],[100,'CN¥100']]) {
    const event={id:'sc',roomId:1,ts:1700000000000,msgType:MsgType.SuperChat,user,sc:{price,message:'支持'}};
    assert(html(renderer(),event).includes(text));
  }
});
test('开放版保留真实点赞计数，拒绝无效计数',()=>{
  const event={id:'like',roomId:1,ts:1700000000000,msgType:MsgType.Interact,interactKind:'like',likeCount:5,user};
  const render=renderer();
  assert.match(html(render,event),/点赞了直播间5次/);
  assert.equal(render.eventDecision({...event,likeCount:-1}),'omit');
});
test('两版使用现场昵称投影，不修改原始事件身份',()=>{
  const event={id:'text',roomId:1,ts:1700000000000,msgType:MsgType.Danmu,user,text:'你好'};
  const original=createBlivechatSharedFeed({document:{mode:'blivechat',themeId:'check',settings:originalSettings,styles:{baseCss:'',customCss:'',visualCss:''}},context:{target:'live',targetId:'live',roomId:'1',displayScale:1}},1);
  for(const render of [original,renderer()]) {
    const node=render(event,{eventId:event.id,enableBilibiliVideoLinks:true,dispatch:()=>false,listPosition:{index:0,count:1}});
    const output=renderToStaticMarkup(createElement(BlcNicknameContext.Provider,{value:{'1':'我的昵称'}},node));
    assert.match(output,/我的昵称/);
  }
  assert.equal(event.user.uname,'观众');
});
