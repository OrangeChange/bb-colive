import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { build } from "esbuild";
import { chromium } from "playwright";

const fallback = "/media/noface.gif";
test("两个共享卡片头像加载失败回退并在地址变化后恢复", async () => {
  const built = await build({ bundle: true, write: false, format: "esm", stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {flushSync} from 'react-dom';
    import {BlivechatEvent} from './src/compat/blivechat/RendererHost.tsx';
    import {OpenLiveEvent} from './src/compat/openlive/components.tsx';
    import {MsgType} from './src/protocol/eventTypeCodes.ts';
    const root = createRoot(document.getElementById('root'));
    window.renderAvatar = (mode, avatar) => flushSync(() => root.render(React.createElement(mode === 'blivechat' ? BlivechatEvent : OpenLiveEvent, {event:{id:'avatar',msgType:MsgType.Danmu,roomId:1,ts:1700000000000,text:'头像',user:{uid:'1',uname:'测试',avatar}}})));
  ` } });
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", req.url === "/app.js" ? "text/javascript" : "text/html");
    res.end(req.url === "/app.js" ? built.outputFiles[0].text : '<div id="root"></div><script type="module" src="/app.js"></script>');
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    let failFirstAvatar = true;
    await page.route("**/avatar-*.png", route => {
      if (route.request().url().endsWith("-a.png") && failFirstAvatar) {
        failFirstAvatar = false;
        return route.abort();
      }
      return route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5mQAAAAASUVORK5CYII=", "base64") });
    });
    await page.route("**/noface.gif", route => route.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForFunction(() => typeof window.renderAvatar === "function");
    for (const mode of ["blivechat", "openlive"]) {
      failFirstAvatar = true;
      await page.evaluate(mode => window.renderAvatar(mode, `/avatar-${mode}-a.png`), mode);
      const image = page.locator("yt-img-shadow img");
      await page.waitForFunction(fallback => document.querySelector("yt-img-shadow img").getAttribute("src") === fallback, fallback, { timeout: 2000 });
      await image.dispatchEvent("error");
      assert.equal(await image.getAttribute("src"), fallback);
      await page.evaluate(mode => window.renderAvatar(mode, `/avatar-${mode}-b.png`), mode);
      assert.equal(await image.getAttribute("src"), `/avatar-${mode}-b.png`);
      await page.evaluate(mode => window.renderAvatar(mode, `/avatar-${mode}-a.png`), mode);
      assert.equal(await image.getAttribute("src"), `/avatar-${mode}-a.png`);
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});


