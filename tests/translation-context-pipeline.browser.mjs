import {createServer} from 'vite';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const cases=JSON.parse(await readFile(new URL('./fixtures/translation-context-cases.json',import.meta.url),'utf8'));
const server=await createServer({server:{host:'127.0.0.1',port:15391},optimizeDeps:{entries:['tests/fixtures/danmakuTranslation.html'],include:['react','react-dom/client'],noDiscovery:false},logLevel:'error'});
await server.listen();const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.goto('http://127.0.0.1:15391/tests/fixtures/danmakuTranslation.html',{waitUntil:'domcontentloaded',timeout:45000});
 await page.getByRole('heading',{name:'事件翻译',exact:true}).waitFor({timeout:30000});
 const report=await page.evaluate(async samples=>{
  const {createRecentConversation}=await import('/src/translation/conversation.ts');
  const {createTranslationQueue}=await import('/src/translation/queue.ts');
  const {translateText}=await import('/src/translation/providers.ts');
  const {DEFAULT_TRANSLATION_SETTINGS}=await import('/src/translation/model.ts');
  const {useTranslation,translatedPresentation}=await import('/src/translation/store.ts');
  const {MsgType}=await import('/src/protocol/eventTypeCodes.ts');
  let pipelineCases=0;
  for(const target of ['ja','en'])for(const item of samples){
   const history=createRecentConversation(()=>100000);
   item.references.forEach((text,index)=>history.record({id:`ref${index}`,roomId:1,ts:90000+index*1000,msgType:MsgType.Danmu,text,user:{uid:String(index+2),uname:`观众${index+2}`}}));
   const event={id:item.id,roomId:1,ts:100000,msgType:MsgType.Danmu,text:item.source,user:{uid:'1',uname:'当前观众'}};history.record(event);
   const settings={...DEFAULT_TRANSLATION_SETTINGS,provider:'gemini',model:'gemini-3.6-flash',source:'zh-CN',target,enabled:true,outputs:{main:{language:target,mode:'translated'}}};
   const results={};let requests=0;
   const queue=createTranslationQueue({settings:()=>settings,cached:key=>results[key],conversation:event=>history.select(event),status:()=>{},save:result=>{results[result.key]=result;},translate:(text,language,config,emotes,context,conversation)=>translateText(text,language,config,async request=>{
    requests++;if(request.body.generationConfig?.thinkingConfig?.thinkingLevel!=='MINIMAL')throw Error('Minimum thinking missing');if(!request.body.systemInstruction.parts[0].text.includes('Understand Before Translating'))throw Error('Chat prompt missing');const messages=request.body.contents;const task=JSON.parse(messages[messages.length-1].parts[0].text);
    if(task.text!==item.source)throw Error('Current text changed');
    if(item.references.length&&!task.reference_messages?.length)throw Error('Original references missing');
    return {candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'A synthetic thought must not appear in the displayed translation.'},{text:item[target]}]}}]};
   },emotes,context,conversation)});
   await Promise.all([queue.request(event,target),queue.request(event,target)]);
   if(requests!==1)throw Error('Duplicate translation request');
   useTranslation.setState({settings,results});
   if(translatedPresentation(event,'main').text!==item[target])throw Error('Translated presentation changed');
   if(event.text!==item.source)throw Error('Original event changed');
   history.clear();if(history.select(event)!==undefined)throw Error('Conversation not cleared');
   pipelineCases++;
  }
  return {pipelineCases,externalModelRequests:0,qualityEvaluation:'not_run'};
 },cases);
 assert.equal(report.pipelineCases,12);assert.deepEqual(errors,[]);console.log(JSON.stringify(report));
}finally{await browser.close();await server.close();}
