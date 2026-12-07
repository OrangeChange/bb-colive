import test from 'node:test';import assert from 'node:assert/strict';import {createServer} from './helpers/vite.mjs';
import {startThemeTargets} from '../src/themes/themeStartup.ts';
const settle=()=>new Promise(r=>setTimeout(r,10));
test('副窗口失败或等待不阻断现场恢复，现场失败不阻断副窗口',async()=>{
 for(const failed of ['live','windows']){
 const seen=[];const stop=startThemeTargets({restoreLive:async()=>{seen.push('live');if(failed==='live')throw Error('read')},restoreWindows:async()=>{seen.push('windows');if(failed==='windows')throw Error('read')},subscribeLive:async apply=>{seen.push('subscribed');apply({displayScale:.7});return()=>seen.push('stopped')},apply:p=>seen.push(p.displayScale),failed:t=>seen.push('failed-'+t)});
 await settle();assert.ok(seen.includes('live')&&seen.includes('windows'));assert.ok(seen.includes('failed-'+failed));if(failed==='windows')assert.ok(seen.includes(.7));stop();
 }
 let applied=false;const stop=startThemeTargets({restoreLive:async()=>{},restoreWindows:()=>new Promise(()=>{}),subscribeLive:async f=>{f({displayScale:.7});return()=>{}},apply:()=>applied=true,failed:()=>{}});await settle();assert.equal(applied,true);stop();
});
test('恢复期间卸载不应用迟到结果且释放订阅',async()=>{let resolve,applied=0,closed=0;const stop=startThemeTargets({restoreLive:async()=>{},restoreWindows:async()=>{},subscribeLive:f=>new Promise(r=>resolve=()=>{f({});r(()=>closed++)}),apply:()=>applied++,failed:()=>{}});await settle();stop();resolve();await settle();assert.equal(applied,0);assert.equal(closed,1)});
test('原生与三套兼容主题恢复使用已发布比例和显示投影，忽略旧原生投影',async()=>{
 const snapshots=new Map();let binding;const applied=[];const css=[];let listener;
 globalThis.__restoreStore={snapshots,get binding(){return binding},css,applied};
 const server=await createServer({configFile:false,ssr:{noExternal:['@tauri-apps/api']},esbuild:{jsx:'automatic'},optimizeDeps:{include:[],noDiscovery:true},server:{middlewareMode:true,watch:null},appType:'custom',logLevel:'silent',plugins:[{name:'restore-test',enforce:'pre',resolveId(id){if(id.endsWith('appData.ts')||id==='../appData.ts')return '\0restore-store';if(id==='@tauri-apps/api/event')return '\0restore-event'},load(id){if(id==='\0restore-store')return `export const load=async path=>({get:async key=>globalThis.__restoreStore.snapshots.get(path+':'+key),values:async()=>[],set:async(key,value)=>globalThis.__restoreStore.snapshots.set(path+':'+key,value),save:async()=>{}});`;if(id==='\0restore-event')return `export const emit=async()=>{};export const listen=async(name,fn)=>()=>{};`}}]});
 try{
 const runtime=await server.ssrLoadModule('/src/themes/nativeThemeRuntime.ts');const registry=await server.ssrLoadModule('/src/themes/themeBindings.ts');
 // Registry uses its supported storage port in the module singleton through the mocked store.
 const adapters=await server.ssrLoadModule('/src/themes/themeModeAdapters.ts');
 for(const mode of ['native','laplace','blivechat','blivechat-open'])for(const target of ['live','windows']){
 const doc=adapters.getThemeModeAdapter(mode).createBuiltinTheme();doc.settings={...doc.settings,showAvatar:false,showUsername:false,showTimestamp:true,maskUsername:true};
 const targetId=mode+target;const b={targetId,targetKind:target,themeId:doc.themeId,revision:doc.revision,displayScale:.7};
 snapshots.set('native-theme-bindings.local.json:bindings',[...snapshots.get('native-theme-bindings.local.json:bindings')??[],b]);
 await registry.themeBindingRegistry.bind(b);
 const projection= mode==='native'?(await server.ssrLoadModule('/src/themes/nativeThemeProjection.ts')).projectNativeTheme(doc):{css:'stale',displayScale:1,display:{baseFontSize:99}};
 if(mode==='native')projection.displayScale=.7;
 snapshots.set('native-theme-runtime.local.json:projection:target:'+targetId,projection);
 snapshots.set('compatible-theme-runtime.local.json:'+targetId,mode==='native'?undefined:{document:doc,context:{target,targetId,displayScale:.7}});
 const stop=await runtime.subscribeNativeThemeTarget(targetId,target,p=>applied.push(p),false);const restored=applied.at(-1);assert.equal(restored.displayScale,.7,mode);if(mode==='blivechat'||mode==='blivechat-open'){assert.equal(restored.display.showAvatar,false);assert.equal(restored.display.showUsername,false);assert.equal(restored.display.showTimestamp,true)}stop();
 }
 }finally{await server.close();delete globalThis.__restoreStore}
});
