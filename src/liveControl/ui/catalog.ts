import type { LaunchCandidate } from '../types'

export const launchCatalog = [
 {id:'obs',name:'OBS Studio',group:'catalogBroadcast',names:['obs studio'],executables:['obs64.exe','obs32.exe']},
 {id:'danmaku',name:'弹幕姬',group:'catalogBroadcast',names:['弹幕姬','bililive_dm'],executables:['bililive_dm.exe']},
 {id:'blivechat',name:'blivechat',group:'catalogBroadcast',names:['blivechat'],executables:['blivechat.exe']},
 {id:'vtube',name:'VTube Studio',group:'catalogAvatar',names:['vtube studio'],executables:['vtube studio.exe']},
 {id:'warudo',name:'Warudo',group:'catalogAvatar',names:['warudo'],executables:['warudo.exe']},
 {id:'persona',name:'LAPLACE Persona',group:'catalogAvatar',names:['laplace persona'],executables:['laplace persona.exe','laplace-persona.exe']},
 {id:'veado',name:'veadotube mini',group:'catalogAvatar',names:['veadotube mini'],executables:['veadotube mini.exe']},
 {id:'pngtuber',name:'PNGTuber Plus',group:'catalogAvatar',names:['pngtuber plus','pngtuberplus'],executables:['pngtuber plus.exe','pngtuberplus.exe']},
 {id:'vrcface',name:'VRCFaceTracking',group:'catalogAvatar',names:['vrcfacetracking'],executables:['vrcfacetracking.exe']},
 {id:'netease',name:'网易云音乐',group:'catalogMusic',names:['网易云音乐','netease cloud music'],executables:['cloudmusic.exe']},
 {id:'qqmusic',name:'QQ音乐',group:'catalogMusic',names:['qq音乐','qqmusic'],executables:['qqmusic.exe']},
 {id:'kugou',name:'酷狗音乐',group:'catalogMusic',names:['酷狗音乐','kugou music'],executables:['kugou.exe']},
 {id:'kuwo',name:'酷我音乐',group:'catalogMusic',names:['酷我音乐','kuwo music'],executables:['kwmusic.exe']},
 {id:'wesing',name:'全民K歌',group:'catalogMusic',names:['全民k歌'],executables:['wesing.exe']},
 {id:'nowplaying',name:'Now Playing Service',group:'catalogMusic',names:['now playing service'],executables:['nowplayingservice.exe','now playing service.exe']},
 {id:'biliaudio',name:'卡西米尔唱片机',group:'catalogMusic',names:['卡西米尔唱片机','biliaudiobot'],executables:['biliaudiobot.exe']},
 {id:'studioone',name:'Studio One / Fender Studio Pro',group:'catalogAudio',names:['studio one','fender studio pro'],executables:['studio one.exe','fender studio pro.exe']},
 {id:'voicemeeter',name:'Voicemeeter Standard',group:'catalogAudio',names:['voicemeeter','voicemeeter standard'],executables:['voicemeeter.exe','voicemeeter_x64.exe']},
 {id:'voicemeeterbanana',name:'Voicemeeter Banana',group:'catalogAudio',names:['voicemeeter banana','voicemeeter banana x64'],executables:['voicemeeterpro.exe','voicemeeterpro_x64.exe']},
 {id:'voicemeeterpotato',name:'Voicemeeter Potato',group:'catalogAudio',names:['voicemeeter potato','voicemeeter potato x64'],executables:['voicemeeter8.exe','voicemeeter8x64.exe']},
 {id:'kook',name:'KOOK',group:'catalogVoice',names:['kook','开黑啦'],executables:['kook.exe','kaiheila.exe']},
 {id:'discord',name:'Discord',group:'catalogVoice',names:['discord'],executables:['discord.exe']},
] as const

export function matchCatalog(item:LaunchCandidate) {
 if(item.kind!=='application'||item.background)return undefined
 const name=item.name.trim().toLowerCase(),filename=(item.resolvedPath||item.target).split(/[\\/]/).pop()?.toLowerCase()
 if(/uninstall|unins\d|卸载|renderer|crash|helper|updater/i.test(`${name} ${filename}`))return undefined
 return launchCatalog.find(entry=>entry.executables.some(value=>value===filename))??launchCatalog.find(entry=>entry.names.some(value=>name===value||name.startsWith(`${value} `)&&/^\d/.test(name.slice(value.length+1))))
}

export function catalogCandidates(items:LaunchCandidate[],mapping:Record<string,LaunchCandidate>={}) {
 return launchCatalog.map(entry=>{const found=items.filter(item=>matchCatalog(item)?.id===entry.id),primary=mapping[entry.id]??found.find(item=>!item.target.startsWith('shell:'))??found[0];return {entry,candidates:primary?[primary]:[]}})
}
