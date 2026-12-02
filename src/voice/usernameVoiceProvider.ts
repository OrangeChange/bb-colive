import type {VoiceProvider} from './voiceProvider.ts';

export function createUsernameVoiceProvider(local: VoiceProvider, online: VoiceProvider): VoiceProvider {
  let active=local;
  const voices=async()=>{try{return (await local.listVoices()).filter(voice=>voice.language==='zh-CN')}catch{return []}};
  return {
    listVoices:voices,
    async synthesize(request) {
      const voice=(await voices())[0];
      active=voice?local:online;
      return active.synthesize({...request,voice:voice?.name ?? 'zh-CN-XiaoxiaoNeural'});
    },
    cancel:requestId=>active.cancel(requestId),
  };
}
