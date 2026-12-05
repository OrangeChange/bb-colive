import {createServer} from "vite";
import {chromium} from "playwright";
import assert from "node:assert/strict";
const server=await createServer({server:{host:"127.0.0.1",port:15396},logLevel:"error"});
await server.listen();
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();
  await page.route("**/*",route=>new URL(route.request().url()).hostname==="127.0.0.1"?route.continue():route.abort());
  await page.goto("http://127.0.0.1:15396/tests/fixtures/nativeLayoutRepair.html");
  await page.waitForFunction(()=>window.setNativeLayoutCase);
  let cases=0;
  for(const theme of ["default","card","bubble","outline","orange"])
    for(const target of ["live","window","review","obs","preview"])
      for(const mode of ["original","platform","bilingual","translated"])
      for(const [contentIndex,body] of ["短句","这是一条较长的醒目留言，用来核对撤回标记随正文自然折行而不会撑出卡片。".repeat(3),"第一行内容\n第二行内容"].entries()){
        await page.evaluate(async({theme,target,mode,contentIndex,body})=>{
          const {useTranslation}=await import("/src/translation/store.ts");
          const {DEFAULT_TRANSLATION_SETTINGS,translationKey,translationEventKey}=await import("/src/translation/model.ts");
          const {getNativeEventSample}=await import("/tests/fixtures/nativeEventSamples.ts");
          const eventChanges={id:"recall-test",scDeleted:true,sc:{price:30,message:body,duration:30,...(mode==="platform"?{trans:"短い翻訳"}:{})}};
          const event={...getNativeEventSample("sc"),...eventChanges};
          const settings={...DEFAULT_TRANSLATION_SETTINGS,enabled:true,source:"zh-CN",target:"ja",outputs:Object.fromEntries(["main","review","display","gift","obs"].map(key=>[key,{language:"ja",mode:mode==="translated"?"translated":mode==="bilingual"?"bilingual":"original"}]))};
          const key=translationKey(event,"ja",settings);
          useTranslation.setState({settings,results:["bilingual","translated"].includes(mode)?{[key]:{key,eventKey:translationEventKey(event),source:body,target:"ja",text:"短い文章",createdAt:1}}:{}});
          delete document.documentElement.dataset.obsBrowser;
          if(target==="obs")document.documentElement.dataset.obsBrowser="true";
          window.setNativeLayoutCase({caseId:`${theme}-${target}-${mode}-${contentIndex}`,theme,target:target==="obs"?"window":target==="preview"?"live":target,width:contentIndex ? 260 : 420,baseSize:contentIndex ? 24 : 16,avatar:true,sampleKeys:["sc"],eventChanges,...(target==="preview"?{previewContext:"live"}:{})});
        },{theme,target,mode,contentIndex,body});
        await page.locator(`[data-fixture-case="${theme}-${target}-${mode}-${contentIndex}"] .event .status.deleted:visible`).first().waitFor();
        await page.evaluate(()=>document.fonts.ready);
        const result=await page.locator(".event").first().evaluate(row=>{
          const badge=[...row.querySelectorAll(".status.deleted")].find(e=>e.getBoundingClientRect().width);
          const block=[...row.querySelectorAll(".message,.bili-translation,.translation")].filter(e=>e.getBoundingClientRect().width).at(-1);
          const walk=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
          let node,last;while(node=walk.nextNode())if(node.textContent.trim()&&!badge.contains(node))last=node;
          const range=document.createRange();range.setStart(last,last.textContent.length-1);range.setEnd(last,last.textContent.length);
          const text=range.getBoundingClientRect(),b=badge.getBoundingClientRect();
          return {sameLine:Math.abs((text.top+text.bottom)/2-(b.top+b.bottom)/2)<Math.max(text.height,b.height)*0.65,flows:badge.parentElement.matches(".message,.bili-translation"),badges:row.querySelectorAll(".status.deleted").length,translation:row.querySelector(".translation")?.getBoundingClientRect().height??0};
        });
        if(!contentIndex)assert.equal(result.sameLine,true,`${theme}/${target}/${mode} 撤回标记被强制换行`);
        assert.equal(result.flows,true,"撤回标记应在文字行流内");
        assert.equal(result.badges,1);
        assert.equal(result.translation,0,"已撤回事件沿用不展示机器译文的规则");
        cases++;
      }
  for(const theme of ["default","card","bubble","outline","orange"])
    for(const mode of ["bilingual","translated"]){
      await page.evaluate(async({theme,mode})=>{
        const {useTranslation}=await import("/src/translation/store.ts");
        const {DEFAULT_TRANSLATION_SETTINGS,translationKey,translationEventKey}=await import("/src/translation/model.ts");
        const {getNativeEventSample}=await import("/tests/fixtures/nativeEventSamples.ts");
        const eventChanges={id:"normal-sc",scDeleted:false,sc:{price:30,message:"普通正文",duration:30}};
        const event={...getNativeEventSample("sc"),...eventChanges};
        const settings={...DEFAULT_TRANSLATION_SETTINGS,source:"zh-CN",target:"ja",outputs:{main:{language:"ja",mode}}};
        const key=translationKey(event,"ja",settings);
        useTranslation.setState({settings,results:{[key]:{key,eventKey:translationEventKey(event),source:"普通正文",target:"ja",text:"通常の本文です",createdAt:1}}});
        delete document.documentElement.dataset.obsBrowser;
        window.setNativeLayoutCase({caseId:`normal-${theme}-${mode}`,theme,target:"live",width:420,baseSize:16,avatar:true,sampleKeys:["sc"],eventChanges});
      },{theme,mode});
      const row=page.locator(`[data-fixture-case="normal-${theme}-${mode}"] .event`);
      await row.waitFor();
      assert.equal(await row.locator(".status.deleted").count(),0);
      assert.equal(await row.locator(".message").innerText(),mode==="translated"?"通常の本文です":"普通正文");
      if(mode==="bilingual")assert.equal(await row.locator(".translation").innerText(),"通常の本文です");
    }
  console.log(JSON.stringify({cases,themes:5,targets:5,translationModes:4,textCases:3,normalScTranslationCases:10,paidCalls:0}));
} finally {await browser.close();await server.close();}
