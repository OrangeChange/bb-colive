import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
const output =
  process.env.UI_TEST_OUTPUT ?? "artifacts/translation-controls-program";
await mkdir(output, { recursive: true });
let count = 0,
  status = 200;
const server = createServer(async (req, res) => {
  for await (const _ of req) {
  }
  count++;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify(
      status === 200
        ? { text: `訳文${count}` }
        : { error: "Service unavailable" },
    ),
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const browser = await chromium.connectOverCDP(
  process.env.TRANSLATION_CDP_URL ?? "http://127.0.0.1:9918",
);
const page = browser
  .contexts()[0]
  .pages()
  .find((p) => !p.url().includes("window="));
let original, secondary;
async function bind(page) {
  await page.waitForFunction(() => performance.getEntriesByType("resource")
    .some(r => /\/assets\/runtime-.*\.js$/.test(r.name)));
  await page.evaluate(async () => {
    const urls = performance.getEntriesByType("resource").map(r => r.name)
      .filter(url => url.startsWith(location.origin + "/assets/") && url.endsWith(".js"));
    const values = (await Promise.all(urls.map(url => import(url)))).flatMap(Object.values);
    const code = (v) =>
      typeof v === "function" ? Function.prototype.toString.call(v) : "";
    window.controlStore = values.find(
      (v) =>
        v &&
        typeof v.getState === "function" &&
        v.getState().settings?.provider,
    );
    window.controlRequest = async (
      event,
      output = "main",
      speak = false,
      refresh = false,
    ) => {
      let started = false,
        stop,
        timer;
      const done = new Promise((resolve, reject) => {
        timer = setTimeout(() => {
          stop();
          reject(Error("Translation request did not finish"));
        }, 30000);
        stop = window.controlStore.subscribe((state) => {
          if (state.pending > 0) started = true;
          if (started && state.pending === 0) {
            clearTimeout(timer);
            stop();
            resolve();
          }
        });
      });
      await window.__TAURI_INTERNALS__.invoke("plugin:event|emit_to", {
        target: { kind: "AnyLabel", label: "main" },
        event: "translation:request",
        payload: { event, output, speak, refresh },
      });
      await done;
    };
    window.controlVoice = values.find(
      (v) => code(v).includes(".isRemoved(") && code(v).includes(".speech"),
    );
    window.controlAuto = values.find(
      (v) =>
        !code(v).startsWith("async") &&
        code(v).includes(".enabled") &&
        code(v).includes(".request(") &&
        code(v).includes("original"),
    );
    if (!window.controlStore || !window.controlRequest)
      throw Error("Translation menu entry unavailable");
  });
}
try {
  await bind(page);
  await page.getByRole("button", { name: "事件翻译", exact: true }).waitFor();
  original = await page.evaluate(() => window.controlStore.getState());
  await page.evaluate((port) => {
    window.controlStore.setState({
      settings: {
        ...window.controlStore.getState().settings,
        provider: "http",
        source: "en",
        target: "ja",
        enabled: true,
        autoEvents: {},
        speech: "translated",
        endpoint: `http://127.0.0.1:${port}`,
        options: {
          requestTemplate: '{"text":"{{text}}"}',
          responsePath: "text",
        },
      },
      results: {},
      error: "",
      limitedUntil: 0,
    });
    window.controlEvent = {
      id: "controls-program",
      roomId: 1,
      ts: Date.now(),
      msgType: 0,
      text: "Welcome to the stream",
    };
  }, server.address().port);
  await page.getByRole("button", { name: "事件翻译", exact: true }).click();
  await page.evaluate(() => window.controlRequest(window.controlEvent, "main"));
  assert.equal(
    count,
    1,
    await page.evaluate(() => window.controlStore.getState().error),
  );
  await page.evaluate(() =>
    window.controlRequest(window.controlEvent, "main", false, true),
  );
  assert.equal(count, 2);
  assert.equal(
    await page.evaluate(
      () =>
        Object.values(window.controlStore.getState().results).find(
          (r) => r.source === window.controlEvent.text,
        )?.text,
    ),
    "訳文2",
  );
  status = 503;
  await page.evaluate(() =>
    window.controlRequest(window.controlEvent, "main", false, true),
  );
  assert.equal(
    await page.evaluate(
      () =>
        Object.values(window.controlStore.getState().results).find(
          (r) => r.source === window.controlEvent.text,
        )?.text,
    ),
    "訳文2",
  );
  status = 200;
  await page.evaluate(async () => {
    window.controlStore.setState({
      settings: {
        ...window.controlStore.getState().settings,
        autoEvents: { chat: false },
      },
    });
    window.controlExcluded = {
      ...window.controlEvent,
      id: "excluded",
      text: "Thank you for joining us",
    };
    if (!window.controlAuto)
      throw Error("Automatic translation entry unavailable");
    window.controlAuto(window.controlExcluded);
    await window.controlVoice(window.controlExcluded);
  });
  assert.equal(count, 3);
  await page.evaluate(() =>
    window.controlRequest(window.controlExcluded, "main"),
  );
  assert.equal(count, 4);
  // The display window sends menu requests to the host and receives refreshed results.
  await page.getByRole("button", { name: "打开弹幕窗", exact: true }).click();
  await page.waitForTimeout(1000);
  secondary = browser
    .contexts()[0]
    .pages()
    .find((p) => p.url().includes("window=display"));
  assert.ok(secondary, "Display window did not open");
  await bind(secondary);
  await secondary.waitForFunction(
    () => window.controlStore.getState().settings.provider === "http",
  );
  const event = await page.evaluate(() => window.controlExcluded);
  await secondary.evaluate(
    (event) => window.controlRequest(event, "display", false, true),
    event,
  );
  await page.waitForFunction(() =>
    Object.values(window.controlStore.getState().results).some(
      (r) => r.text === "訳文5",
    ),
  );
  await secondary.waitForFunction(() =>
    Object.values(window.controlStore.getState().results).some(
      (r) => r.text === "訳文5",
    ),
  );
  assert.equal(count, 5);
  await page.evaluate(() =>
    window.controlStore.setState({
      settings: {
        ...window.controlStore.getState().settings,
        autoEvents: { chat: true },
      },
      error: "",
    }),
  );
  status = 429;
  await page.evaluate(() =>
    window.controlRequest(
      { ...window.controlEvent, id: "limited" },
      "main",
      false,
      true,
    ),
  );
  const limitedUntil = await page.evaluate(
    () => window.controlStore.getState().limitedUntil,
  );
  assert.ok(limitedUntil > Date.now());
  await page.evaluate(() =>
    window.controlAuto({ ...window.controlEvent, id: "after-limit" }),
  );
  assert.equal(count, 6);
  await page.getByRole("status").filter({hasText:"秒后恢复接收新消息"}).scrollIntoViewIfNeeded();
  await page.screenshot({ path: output + "/program-translation-state.png" });
  await writeFile(
    output + "/acceptance.json",
    JSON.stringify(
      {
        singleRefresh: true,
        retainedOnFailure: true,
        scopeAndSpeech: true,
        secondaryRefresh: true,
        rateLimitState: true,
        requestCount: count,
      },
      null,
      2,
    ),
  );
  console.log(
    "Packaged application: refresh, failure retention, auto/speech scope, secondary refresh and rate-limit state passed",
  );
} finally {
  if (original)
    await page.evaluate(
      (state) => window.controlStore.setState(state),
      original,
    );
  if (secondary)
    await secondary
      .evaluate(() =>
        window.__TAURI_INTERNALS__.invoke("plugin:window|destroy", {
          label: "display",
        }),
      )
      .catch(() => {});
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
