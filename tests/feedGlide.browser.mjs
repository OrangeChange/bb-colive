import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({ headless: true, args: ["--disable-gpu"] });
const modes = ["native", "laplace", "blivechat", "blivechat-open"];
async function run(target, mode, direction = "bottom") {
  const p = await browser.newPage({ viewport: { width: 480, height: 300 } });
  let errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 115)));
  try {
    await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    await p.goto(
      (target === "windows"
        ? (process.env.NATIVE_EVENT_TEST_URL || "http://127.0.0.1:15473") +
          "/tests/fixtures/styleCommonWindow.html?kind=display&animation=slide&"
        : (process.env.FEED_TEST_URL || "http://127.0.0.1:15472") + "/tests/fixtures/feedGlide.html?") +
        new URLSearchParams({ mode, target, direction }),
      { timeout: 45000 },
    );
    if (target === "windows") {
      await p.waitForFunction(
        () =>
          [...document.querySelectorAll("button")].some(
            (b) => b.textContent === "\u8ffd\u52a0\u4e8b\u4ef6" && !b.disabled,
          ),
        null,
        { timeout: 8000 },
      );
      await p.evaluate(() => {
        let seq = 0;
        const btn = [...document.querySelectorAll("button")].find((b) => b.textContent === "\u8ffd\u52a0\u4e8b\u4ef6");
        window.add = (n) => {
          while (n-- > 0) {
            btn.click();
            seq++;
          }
          return seq;
        };
        window.add(25);
      });
    }
    await p.waitForTimeout(900);
    const result = await p.evaluate(async (direction) => {
      function get(root) {
        if (!root) return;
        const host = root.querySelector("[data-laplace-shared-feed],[data-blc-shared-feed]"),
          iframe = root.querySelector("iframe");
        return host?.shadowRoot
          ? get(host.shadowRoot)
          : iframe
            ? get(iframe.contentDocument)
            : (root.querySelector(".scene-live-list") ??
              root.querySelector("#item-scroller,.scroll-area.size-full") ??
              root.querySelector(".event-list"));
      }

      let e = get(document);
      if (!e) throw Error("没有滚动容器");
      while (e.parentElement && getComputedStyle(e).overflowY === "visible") e = e.parentElement;
      const rows = () => [
        ...e.querySelectorAll(".event-row-slot[data-event-id],[data-compatible-event-id],.event[data-event-id]"),
      ];
      const next = () => new Promise(requestAnimationFrame);
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const gap = () => Math.round(direction === "top" ? e.scrollTop : e.scrollHeight - e.clientHeight - e.scrollTop);
      const stats = [];
      const row = rows()[direction === "top" ? 1 : rows().length - 2];
      if (!row) throw Error("没有初始行");
      const y = () => row.getBoundingClientRect().top;
      let last = y(),
        moves = 0,
        reverse = 0;
      window.add(1);
      for (const start = performance.now(); performance.now() - start < 400;) {
        await next();
        const delta = y() - last;
        last = y();
        if (Math.abs(delta) > 0.4) moves++;
        if ((direction === "top" ? -delta : delta) > 1) reverse++;
      }
      const id = (r) => r.dataset.eventId || r.dataset.compatibleEventId;
      const tail = () => id(rows()[direction === "top" ? 0 : rows().length - 1]);
      const initial = tail();
      window.burst = async () => {
        e = get(document);
        const previous = rows().at(-2);
        if (!previous?.isConnected) throw Error("未找到缩放后的现场事件");
        let y = previous.getBoundingClientRect().top,
          frames = 0;
        window.add(4);
        for (const start = performance.now(); performance.now() - start < 400;) {
          await next();
          const current = previous.getBoundingClientRect().top;
          if (current < y - 0.5) frames++;
          y = current;
        }
        return { frames, gap: gap() };
      };
      window.anchor = () => {
        e = get(document);
        const box = e.getBoundingClientRect();
        const row = rows().find((r) => r.getBoundingClientRect().top >= box.top - 1);
        return [id(row), Math.round(row.getBoundingClientRect().top - box.top), gap()];
      };
      for (const rate of [2, 10, 60]) {
        const latency = [],
          frames = [],
          pending = new Map();
        const start = performance.now();
        let sent = 0,
          previous = start;
        while (performance.now() - start < 2000 || pending.size) {
          await next();
          const now = performance.now();
          if (now - start > 3200) break;
          frames.push(now - previous);
          previous = now;
          const count = Math.min(2 * rate, Math.floor(((now - start) * rate) / 1000) + 1) - sent;
          if (count > 0) {
            const end = window.add(count);
            sent += count;
            for (let i = end - count + 1; i <= end; i++) pending.set(i, now);
          }
          const box = e.getBoundingClientRect();
          for (const r of rows()) {
            const key = Number(id(r)?.match(/(\d+)$/)?.[1]);
            if (!pending.has(key)) continue;
            const b = r.getBoundingClientRect();
            if (b.bottom > box.top + 1 && b.top < box.bottom - 1) {
              latency.push(performance.now() - pending.get(key));
              pending.delete(key);
            }
          }
        }
        await wait(340);
        const p95 = (a) => Math.round(a.sort((a, b) => a - b)[Math.ceil(0.95 * a.length) - 1] || 0);
        stats.push({
          rate,
          visible: latency.length,
          p95: p95(latency),
          frame: p95(frames),
          slow: frames.filter((f) => f > 34).length,
          gap: gap(),
          tail: tail(),
        });
      }
      return { initial, moves, reverse, stats };
    }, direction);
    console.log(JSON.stringify({ target, mode, direction, ...result, errors }));
    assert.deepEqual(errors, []);
    assert.ok(result.moves >= 2);
    assert.equal(result.reverse, 0);
    for (const r of result.stats) {
      assert.ok(Math.abs(r.gap) <= 2);
      assert.equal(r.visible, 2 * r.rate);
    }
    if (target === "live" && direction === "bottom") {
      await p.mouse.move(190, 144);
      await p.mouse.wheel(0, -200);
      await p.waitForTimeout(650);
      const before = await p.evaluate(() => window.anchor());
      assert.ok(before[2] > 4);
      await p.evaluate(() => window.add(2));
      await p.waitForTimeout(430);
      const after = await p.evaluate(() => window.anchor());
      assert.equal(after[0], before[0]);
      assert.ok(Math.abs(after[1] - before[1]) <= 2);
      await p.setViewportSize({ width: 330, height: 265 });
      await p.waitForTimeout(430);
      assert.equal(await p.evaluate(() => window.anchor()[0]), before[0]);
      await p.mouse.wheel(0, 2000);
      await p.waitForTimeout(670);
      await p.evaluate(() => window.add(1, 0.7));
      await p.waitForTimeout(430);
      assert.ok(Math.abs(await p.evaluate(() => window.anchor()[2])) <= 2);
      await p.setViewportSize({ width: 480, height: 102 });
      await p.evaluate(() => window.add(0, 1));
      await p.waitForTimeout(400);
      const burst = await p.evaluate(() => window.burst());
      assert.ok(burst.frames >= 3 && Math.abs(burst.gap) <= 2, JSON.stringify(burst));
    }
  } finally {
    await p.close();
  }
}
let failures = 0;
try {
  for (const target of ["live", "windows", "obs", "preview"])
    for (const mode of modes) {
      try {
        await run(target, mode, process.env.GLIDE_DIRECTION || "bottom");
      } catch (e) {
        failures++;
        console.error(target, mode, e.message);
      }
    }
} finally {
  await browser.close();
}
assert.equal(failures, 0);
