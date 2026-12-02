import test from 'node:test';
import assert from 'node:assert/strict';
import {createUsernameVoiceProvider} from '../src/voice/usernameVoiceProvider.ts';
test('用户名优先系统普通话；没有普通话时才使用在线普通话',async()=>{
 for(const localAvailable of [true,false]) {
  let used,voice;
  const provider=(kind,voices)=>({listVoices:async()=>voices,synthesize:async request=>{used=kind;voice=request.voice;return new Uint8Array([1])},cancel:async()=>{}});
  const local=provider('local',localAvailable?[{name:'huihui',language:'zh-CN'}]:[{name:'english',language:'en-US'}]);
  const online=provider('online',[]);const result=createUsernameVoiceProvider(local,online);
  await result.synthesize({text:'示例用户',voice:'en-US',rate:1,pitch:0,volume:1,requestId:'test'});
  assert.equal(used,localAvailable?'local':'online');assert.equal(voice,localAvailable?'huihui':'zh-CN-XiaoxiaoNeural');
 }
});
