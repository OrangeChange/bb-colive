import {createServer} from "vite";
import {chromium} from "playwright";
import assert from "node:assert/strict";

const server = await createServer({server:{host:"127.0.0.1",port:15394},logLevel:"error"});
await server.listen();
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage();
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",route=>new URL(route.request().url()).hostname==="127.0.0.1" ? route.continue() : route.abort());
  await page.goto("http://127.0.0.1:15394/tests/fixtures/nativeLayoutRepair.html",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.setNativeLayoutCase,{}, {timeout:60000});
  const report=await page.evaluate(async()=>{
    const {createTranslationQueue}=await import("/src/translation/queue.ts");
    const {translateText}=await import("/src/translation/providers.ts");
    const {translationUsage,resetTranslationUsage}=await import("/src/translation/usage.ts");
    const {useTranslation,translatedPresentation}=await import("/src/translation/store.ts");
    const {DEFAULT_TRANSLATION_SETTINGS}=await import("/src/translation/model.ts");
    const {getNativeEventSample}=await import("/tests/fixtures/nativeEventSamples.ts");
    const {translationQueue,clearTranslationConversation}=await import("/src/translation/runtime.ts");
    if(window.__TAURI_INTERNALS__)throw Error("Expected isolated browser");
    resetTranslationUsage();
    const settings={...DEFAULT_TRANSLATION_SETTINGS,provider:"gemini",model:"gemini-3.6-flash",source:"zh-CN",target:"ja",enabled:true,outputs:Object.fromEntries(["main","display","obs","review"].map(key=>[key,{language:"ja",mode:"translated"}]))};
    useTranslation.setState({settings,results:{}});
    let time=1000,requests=0;
    const patch={id:"cache-a",roomId:1,text:"今天能休息吗？"};
    const event={...getNativeEventSample("text"),...patch};
    const queue=createTranslationQueue({settings:()=>settings,now:()=>time,cached:key=>useTranslation.getState().results[key],save:result=>useTranslation.setState(state=>({results:{...state.results,[result.key]:result}})),status:()=>{},translate:(...args)=>translateText(args[0],args[1],args[2],async request=>{
      requests++;
      if(request.body.cachedContent || request.body.cache_control)throw Error("Explicit caching prohibited");
      return {usageMetadata:{promptTokenCount:900,cachedContentTokenCount:requests===1?600:0},candidates:[{content:{parts:[{text:"今日は休めますか？"}]}}]};
    },...args.slice(3))});
    await Promise.all([queue.request(event,"ja"),queue.request({...event,id:"cache-b"},"ja")]);
    if(requests!==1)throw Error("Concurrent duplicate reached transport");
    await queue.request({...event,id:"cache-c"},"ja");
    if(requests!==1)throw Error("Local duplicate reached transport");
    await queue.request(event,"ja",true,true);
    if(requests!==2)throw Error("Retranslation did not bypass cache");
    time+=60000;
    await queue.request({...event,id:"expired"},"ja");
    if(requests!==3)throw Error("Expired translation reused");
    queue.reset();
    await queue.request({...event,id:"new-session"},"ja");
    if(requests!==4)throw Error("New session reused old translation");
    const pending=translationQueue.request({...event,id:"cancelled-real-runtime"},"ja",true);
    clearTranslationConversation();
    if(await pending)throw Error("Disconnected runtime saved a result");
    for(const output of ["main","display","obs","review"])if(translatedPresentation(event,output).text!=="今日は休めますか？")throw Error("Event projection changed");
    window.setNativeLayoutCase({target:"live",theme:"default",width:500,baseSize:16,avatar:true,sampleKeys:["text"],eventChanges:patch});
    const usage=translationUsage();
    if(usage[0].responses!==4 || usage[0].cacheHitResponses!==1)throw Error("Usage double-counted local reuse");
    return {requests,localHits:queue.cacheStats().localHits,sharedHits:queue.cacheStats().sharedHits,usage,externalModelRequests:0};
  });
  await page.locator(".event .message:visible").filter({hasText:"今日は休めますか？"}).waitFor();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(report));
} finally {await browser.close();await server.close();}
