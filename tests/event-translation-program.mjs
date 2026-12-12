import { chromium } from "playwright";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const output =
  process.env.UI_TEST_OUTPUT ?? "artifacts/event-translation-program";
await mkdir(output, { recursive: true });
const requests = [];
const server = createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  const request = JSON.parse(body);
  requests.push(request);
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      choices: [{ message: { content: JSON.parse(request.messages[request.messages.length-1].content).text } }],
    }),
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.connectOverCDP(
  process.env.UI_TEST_CDP ?? "http://127.0.0.1:9918",
);
try {
  const page = browser.contexts()[0].pages()[0];
  const results = await page.evaluate(async (port) => {
    const urls = performance.getEntriesByType("resource").map(r => r.name)
      .filter(url => url.startsWith(location.origin + "/assets/") && url.endsWith(".js"));
    const values = (await Promise.all(urls.map(url => import(url)))).flatMap(Object.values);
    const store = values.find(
      (v) =>
        typeof v === "function" &&
        typeof v.getState === "function" &&
        v.getState()?.settings?.provider,
    );
    const translate = values.find(
      (v) =>
        typeof v === "function" &&
        Function.prototype.toString.call(v).includes(".speech") &&
        Function.prototype.toString.call(v).includes(".isRemoved("),
    );
    if (!store || !translate) throw Error("Translation entry unavailable");
    const originalSettings = store.getState().settings;
    const event = {
      id: "terminology-program",
      roomId: 1,
      ts: Date.now(),
      msgType: 4,
      user: { uid: "synthetic", uname: "测试用户" },
      lottery: {
        awardName: "总督",
        awardNum: 2,
        requireText: "总督可参与，粉丝牌至少5级",
        danmu: "原样发送",
      },
    };
    const original = JSON.stringify(event);
    try {
      store.setState((s) => ({
        settings: {
          ...s.settings,
          enabled: false,
          provider: "mymemory",
          source: "zh-CN",
          target: "en",
          endpoint: "",
          model: "",
          options: {},
          glossary: "",
          prompt: "",
          speech: "translated",
        },
      }));
      const free = await translate(event);
      const cached = Object.values(store.getState().results).find(
        (x) =>
          x.source === event.lottery.requireText &&
          x.target === "en" &&
          x.key.includes("participation"),
      );
      store.setState((s) => ({
        settings: {
          ...s.settings,
          provider: "openai",
          endpoint: `http://127.0.0.1:${port}/v1`,
          model: "event-model",
          target: "ja",
          prompt: "Keep it short.",
        },
      }));
      const model = await translate({
        ...event,
        id: "terminology-model",
        lottery: {
          ...event.lottery,
          requireText: "测试用户是总督，粉丝牌至少5级",
        },
      });
      const chat = await translate({
        id: "free-chat",
        roomId: 1,
        ts: Date.now(),
        msgType: 0,
        user: event.user,
        text: "总督住在花园里",
      });
      const sc = await translate({
        id: "free-sc",
        roomId: 1,
        ts: Date.now(),
        msgType: 2,
        user: event.user,
        sc: { message: "我在研究总督的历史", priceRmb: 30 },
      });
      return {
        free: free.text,
        model: model.text,
        chat: chat.text,
        sc: sc.sc?.message,
        freeResult: cached?.text,
        unchanged: JSON.stringify(event) === original,
        cacheKey: cached?.key,
      };
    } finally {
      store.setState({ settings: originalSettings });
    }
  }, server.address().port);
  assert.equal(results.unchanged, true);
  assert.match(results.free, /Lottery/);
  assert.match(results.free, /Governor/);
  assert.match(results.freeResult, /Governor/);
  assert.match(results.freeResult, /Fan medal/);
  assert.ok(!results.freeResult.includes("__KEEP_"));
  assert.match(results.model, /抽選/);
  assert.match(results.model, /総督/);
  assert.match(results.model, /ファンメダル/);
  assert.match(results.model, /测试用户/);
  const eventRequest = requests.find((r) =>
    r.messages[0].content.includes("participation requirements"),
  );
  assert.ok(eventRequest);
  assert.match(eventRequest.messages[0].content, /Keep it short/);
  assert.match(eventRequest.messages[0].content, /Governor|総督/);
  assert.ok(!JSON.parse(eventRequest.messages[eventRequest.messages.length-1].content).text.includes("测试用户"));
  for (const text of ["总督住在花园里", "我在研究总督的历史"]) {
    const request = requests.find((r) => JSON.parse(r.messages[r.messages.length-1].content).text === text);
    assert.ok(request);
    assert.ok(!request.messages[0].content.includes("Project terminology"));
  }
  await writeFile(
    `${output}/result.json`,
    JSON.stringify({ results, requests }, null, 2),
  );
  await page.screenshot({ path: `${output}/program.png` });
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
