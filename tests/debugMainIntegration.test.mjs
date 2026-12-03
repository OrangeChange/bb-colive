import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {toArchiveMutations,stableArchiveEventKey} from '../src/archive/archiveEventMutations.ts';
import {MsgType} from '../src/protocol/eventTypeCodes.ts';
import {DEBUG_ROOM_ID} from '../src/debug/debugRoom.ts';
import {createGiftEffectLoader} from '../src/protocol/giftEffects.ts';

test('调试弹幕撤回更新原记录，不新增控制消息',()=>{
  const mutations=toArchiveMutations([{id:'recall',roomId:DEBUG_ROOM_ID,ts:1,msgType:MsgType.Recall,recallTarget:'original'}]);
  assert.equal(mutations.length,1);
  assert.equal(mutations[0].kind,'update');
  assert.deepEqual(mutations[0].targetEventKeys,[stableArchiveEventKey(DEBUG_ROOM_ID,'original')]);
  assert.deepEqual(mutations[0].patch,{danmuDeleted:true});
});

test('调试房间切换素材后只使用新房间的特效',async()=>{
  const calls=[];
  const loader=createGiftEffectLoader({getGiftEffectConfig:async(room)=>{
    calls.push(room);
    return {full_sc_resource:{conf_list:[{id:room,bind_gift_ids:[1],plan_platform:[2],web_mp4:`${room}.mp4`,web_mp4_json:`${room}.json`}]}};
  }});
  await loader.loadGiftEffectResources(DEBUG_ROOM_ID,'',645306);
  assert.equal(loader.getGiftEffect({id:1,effect:2,effectId:645306},DEBUG_ROOM_ID)?.webMp4,'645306.mp4');
  await loader.loadGiftEffectResources(DEBUG_ROOM_ID,'',123);
  assert.equal(loader.getGiftEffect({id:1,effect:2,effectId:645306},DEBUG_ROOM_ID),null);
  assert.equal(loader.getGiftEffect({id:1,effect:2,effectId:123},DEBUG_ROOM_ID)?.webMp4,'123.mp4');
  assert.deepEqual(calls,[645306,123]);
});

test('主分支调试模块不依赖工具箱和侧边工作台',async()=>{
  for(const entry of await readdir(new URL('../src/debug/',import.meta.url),{recursive:true,withFileTypes:true})){
    if(!entry.isFile()||!/\.tsx?$/.test(entry.name))continue;
    const text=await readFile(`${entry.parentPath}/${entry.name}`,'utf8');
    assert.doesNotMatch(text,/(?:from|import\()\s*["'][^"']*(?:workbench\/|Toolbox|LiveRoomWorkbench)/,entry.name);
  }
});
