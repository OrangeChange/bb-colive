import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 950 } });
  page.setDefaultTimeout(4000);
  page.on("pageerror", error => console.error(error.message));
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await page.goto((process.env.TEST_ORIGIN ?? "http://127.0.0.1:1446") + "/tests/fixtures/nativeLayoutRepair.html", { timeout: 30000 });
  await page.waitForFunction(() => window.setNativeLayoutCase);
  await page.evaluate(() => {
    window.spoken = 0;
    window.addEventListener("fixture-speak", () => window.spoken++);
  });
  let count = 0;
  for (const theme of ["default", "card", "bubble", "outline", "orange", "sound", "sticker"]) {
    for (const dark of [false, true]) for (const width of [280, 480]) {
      const config = { theme, dark, width, avatar: width === 480, baseSizeCase: true, animate: true,
        target: "live", sampleKeys: ["text", "translated-sc", "normal-gift", "guard", "honor"], caseId: String(++count) };
      await page.evaluate(state => window.setNativeLayoutCase(state), config);
      const slots = page.locator('[data-fixture-case="' + count + '"] .event-row-slot-content');
      await slots.first().waitFor();
      const slot = slots.first();
      // 取贴纸内部、远离右侧菜单渐变的区域，检查不透明底色上也能看到高光。
      let clip, resting;
      if (theme === "sticker" && width === 480) {
        await page.mouse.click(840, 810);
        await page.waitForTimeout(500);
        assert.equal(await slot.evaluate(n => getComputedStyle(n, "::before").opacity), "0");
        const box = await slot.locator(".event-row").boundingBox();
        clip = { x: Math.floor(box.x + 45), y: Math.floor(box.y + box.height / 2 - 4), width: 8, height: 8 };
        resting = await page.screenshot({ clip });
      }
      await slot.hover();
      await page.waitForTimeout(350);
      if (resting) assert.ok(!resting.equals(await page.screenshot({ clip })), "高光必须覆盖贴纸内部");
      const checks = await slots.evaluateAll(nodes => nodes.map(n => {
        const actions = n.querySelector(":scope > .event-row-actions");
        const a = actions.getBoundingClientRect(), box = n.getBoundingClientRect();
        const high = getComputedStyle(n, "::before"), fade = getComputedStyle(n, "::after");
        return [Math.abs(box.width - parseFloat(high.width)) <= 1,
          Math.abs(box.height - parseFloat(getComputedStyle(n).paddingBottom) - parseFloat(high.height)) <= 1,
          Math.abs(a.top + a.height / 2 - box.top - parseFloat(high.height) / 2) <= 1,
          +getComputedStyle(actions).zIndex > +fade.zIndex && +fade.zIndex > +high.zIndex && +high.zIndex > 0 && high.pointerEvents === "none", a.right <= box.right + 1, high.opacity, fade.opacity];
      }));
      assert.equal(checks.length, 5);
      assert.ok(checks.every(c => c.slice(0, 5).every(Boolean)), JSON.stringify({ theme, width, checks }));
      assert.deepEqual(checks[0].slice(5), ["1", "1"]);
      if (theme === "sticker") assert.match(await slot.locator(".event-row").evaluate(n => getComputedStyle(n).animationName), /sticker-in/);
      const buttons = slot.locator(".event-row-actions button");
      assert.ok(await buttons.evaluateAll(nodes => nodes.length > 1 && nodes.every(n => {
        const b = n.getBoundingClientRect();
        return getComputedStyle(n).opacity === "1" && n.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      })), theme);
      await slot.locator(".event-quick-action").first().click();
      assert.equal(await page.evaluate(() => window.spoken), count);
      const trigger = slot.locator(".event-menu-trigger");
      await trigger.click();
      const menu = page.getByRole("menu").first();
      await menu.waitFor();
      await page.mouse.move(840, 810);
      await page.waitForTimeout(170);
      assert.equal(await slot.evaluate(n => getComputedStyle(n, "::before").opacity), "1");
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      await trigger.focus();
      await page.keyboard.press("ArrowDown");
      await menu.waitFor();
      await page.keyboard.press("Escape");
      await menu.waitFor({ state: "hidden" });
      for (const item of (await slots.all()).slice(2)) {
        await item.hover();
        await page.waitForTimeout(200);
        const usable = await item.evaluate(n => [...n.querySelectorAll(".event-gift-effect-trigger,.event-effect-trigger,.event-row-actions button")].every(button => {
          const b = button.getBoundingClientRect();
          return !b.width || button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
        }));
        assert.ok(usable, theme + width + await item.locator(".event").getAttribute("class"));
      }
    }
    console.log(theme, count);
  }
  await page.evaluate(() => window.setNativeLayoutCase({ target: "window", theme: "sticker", baseSizeCase: true, width: 480, sampleKeys: ["text"] }));
  await page.locator(".gift-window-log .event").first().waitFor();
  assert.equal(await page.locator(".event-row-actions").count(), 0);
  assert.equal(await page.locator(".event-row-slot-content").first().evaluate(n => getComputedStyle(n, "::before").content), "none");
} finally {
  await browser.close();
}
