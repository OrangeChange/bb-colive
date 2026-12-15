import { chromium } from "playwright";
import { createServer } from "vite";
import assert from "node:assert/strict";
const server = await createServer({server:{host:"127.0.0.1", port:14874, strictPort:true, hmr:false}, logLevel:"error"});
await server.listen();
const browser = await chromium.launch({ channel:"msedge", headless:true });
try {
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", error => {console.error(error.message);errors.push(error.message)});
  await page.route("**/*", route => route.request().url().startsWith("http://127.0.0.1:") ? route.continue() : route.abort());
  await page.goto("http://127.0.0.1:14874/tests/fixtures/compatibleRandom.html",{timeout:60000});
  await page.waitForFunction(() => window.show !== undefined);
  const list = page.locator(".random-event-list");
  for (const mode of ["laplace","blivechat","blivechat-open"]) {
    for (const preview of [false,true]) for (const scale of [1,0.7,1.3]) {
      await page.evaluate(args => { window.show(args); },{mode,preview,scale});
      await page.waitForTimeout(400);
      const boxes = await list.evaluate(node => [node,...node.children].filter(el=>el.offsetHeight).map(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return {x,y,width,height,text:el.innerText.slice(0,12)};
      }));
      const canvas=boxes.shift();
      console.log(mode,preview,scale,canvas?.width,canvas?.height,boxes.length);
      assert.ok(boxes.length>0 && boxes.length<=6);
      assert.ok(Math.abs(canvas.width-1280)<3 && Math.abs(canvas.height-720)<3);
      for(const [i,a] of boxes.entries()){
        assert.ok(a.width<=402 && a.height>0);
        assert.ok(a.x+a.width<=488 || a.x>=792);
        for(const b of boxes.slice(i+1)) assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
      }
      assert.equal(await page.locator(".sticky-area").count(),0);
    }
    await page.evaluate(mode => {window.show({mode, preview:true, custom:true, kinds:["弹幕"]})}, mode);
    await page.waitForTimeout(200);
    const chat = await list.locator(".event-row-slot:visible").evaluateAll(rows => rows.map(row => ({
      x: row.getBoundingClientRect().left, paid: row.hasAttribute("data-event-paid"), text: row.innerText
    })));
    assert.ok(chat.length && chat.every(row => row.x >= 704 && !row.paid && row.text.trim()));
    const checkSource = () => page.evaluate(mode => window.checkSource(mode), mode);
    assert.ok(await checkSource(), mode + " static source");
    const dynamic = playing => page.evaluate(args => { window.show(args); },{mode,preview:true,motion:"dynamic",speed:2,playing,kinds:["弹幕"]});
    await dynamic(true);
    const first = list.locator(".event-row-slot:visible").first();
    await first.waitFor();
    assert.ok(await checkSource(), mode + " dynamic source");
    await dynamic(false);
    await page.waitForTimeout(150);
    const paused = await first.boundingBox();
    await page.waitForTimeout(250);
    assert.deepEqual(await first.boundingBox(), paused);
    await dynamic(true);
    await page.waitForTimeout(300);
    assert.ok((await first.boundingBox()).y < paused.y);
    await page.evaluate(mode => window.show({mode,random:false}),mode);
    await list.waitFor({state:"detached"});
    await page.locator("iframe").first().waitFor({state:"attached"});
    for (const [restart, motion] of ["static","dynamic","static","dynamic"].entries()) {
      await page.evaluate(args => { window.show(args); }, { mode, preview:true, random:false, motion, restart, speed:2 });
      await page.waitForFunction(() => {
        const doc = document.querySelector("iframe")?.contentDocument;
        return !!doc?.querySelector("#item-scroller,.scroll-area") && !!doc.body.innerText.trim();
      });
      await page.waitForTimeout(250);
      assert.equal(await page.locator("iframe").count(), 1);
      assert.deepEqual(errors, []);
    }
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();await server.close()}
