import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
const output=process.env.UI_TEST_OUTPUT ?? 'artifacts/translation';
await mkdir(output,{recursive:true});
const server=createServer(async(req,res)=>{
 let body='';for await(const part of req)body+=part;
 const value=JSON.parse(body);
 if(req.url==='/v1/chat/completions'){assert.equal(value.model,'synthetic-model');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:'こんにちは'}}]}));}
 else {assert.equal(value.text,'Hello from a synthetic test');assert.equal(value.to,'ja');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:[{text:'こんにちは'}]}));}
});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const port=server.address().port;
const browser=await chromium.connectOverCDP('http://127.0.0.1:9918');const page=browser.contexts()[0].pages()[0];
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.getByRole('button',{name:'事件翻译',exact:true}).click();
await page.getByRole('heading',{name:'事件翻译',exact:true}).waitFor();
async function select(name,value){await page.getByRole('combobox',{name,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();}
await select('翻译引擎','Google Cloud Translation');await select('接口版本','Advanced（术语支持）');
await page.getByRole('textbox',{name:'项目 ID',exact:true}).fill('synthetic-project');await page.getByRole('textbox',{name:'资源区域',exact:true}).fill('us-central1');
await select('翻译引擎','DeepL');await select('翻译引擎','Google Cloud Translation');
assert.equal(await page.getByRole('textbox',{name:'项目 ID',exact:true}).inputValue(),'synthetic-project');
assert.equal(await page.getByRole('textbox',{name:'资源区域',exact:true}).inputValue(),'us-central1');
await page.locator('details').evaluateAll(els=>els.forEach(el=>el.open=true));await page.getByRole('textbox',{name:'术语表 ID',exact:true}).fill('synthetic-terms');
await page.screenshot({path:`${output}/program-google-advanced.png`,fullPage:true});
for(const provider of ['Azure Translator','百度翻译','有道翻译','彩云小译','LibreTranslate','Gemini GenerateContent','Anthropic Messages'])await select('翻译引擎',provider);
await select('目标语言','日本語');await select('翻译引擎','HTTP 接口');
await page.getByRole('textbox',{name:'服务地址',exact:true}).fill(`http://127.0.0.1:${port}/translate`);
await page.locator('details').evaluateAll(els=>els.forEach(el=>el.open=true));
await page.getByRole('textbox',{name:'JSON 请求模板',exact:true}).fill('{"text":"{{text}}","to":"{{target}}"}');
await page.getByRole('textbox',{name:'译文字段路径',exact:true}).fill('data.0.text');
await page.getByRole('textbox',{name:'测试文本',exact:true}).fill('Hello from a synthetic test');
await page.getByRole('button',{name:'测试翻译',exact:true}).click();await page.locator('p[lang]').filter({hasText:'こんにちは'}).waitFor();
await select('翻译引擎','OpenAI Chat Completions');await select('服务地址类型','自定义地址');await page.getByRole('textbox',{name:'服务地址',exact:true}).fill(`http://127.0.0.1:${port}/v1`);await page.getByRole('combobox',{name:'模型名称',exact:true}).fill('synthetic-model');
await page.getByRole('button',{name:'测试翻译',exact:true}).click();await page.locator('p[lang]').filter({hasText:'こんにちは'}).waitFor();
await select('翻译引擎','MyMemory');await select('目标语言','简体中文');
await page.getByRole('textbox',{name:'测试文本',exact:true}).fill('Welcome to the stream!');await page.getByRole('button',{name:'测试翻译',exact:true}).click();await page.locator('p[lang]').waitFor({timeout:40000});
const result=await page.locator('p[lang]').innerText();assert.ok(result.trim());
assert.equal(await page.getByText('分别设置',{exact:true}).count(),0);
assert.equal(await page.getByRole('combobox',{name:/目标语言/}).count(),1);
await page.screenshot({path:`${output}/program-providers-final.png`,fullPage:true});
await page.setViewportSize({width:360,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:`${output}/program-providers-narrow.png`,fullPage:true});await (await page.context().newCDPSession(page)).send('Emulation.clearDeviceMetricsOverride');
assert.deepEqual(errors,[]);console.log(JSON.stringify({freeTranslation:result,configurationRetention:true,customHttp:true,openAiLocal:true}));
await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('plugin:event|emit',{event:'app:prepare-quit',payload:{}}));
await browser.close();await new Promise(resolve=>server.close(resolve));
