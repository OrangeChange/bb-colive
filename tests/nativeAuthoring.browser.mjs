import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  await page.route("https://**/*", route => route.request().resourceType() === "image"
    ? route.fulfill({ path: "public/media/native-preview/asset-003.webp" })
    : route.abort());
  await page.goto((process.env.VITE_URL || "http://127.0.0.1:1420") + "/tests/fixtures/nativeLayoutRepair.html");
  await page.waitForFunction(() => window.setNativeLayoutCase);
  let id = 0;
  async function render(theme, changes) {
    const state = {
      caseId: String(++id), theme, target: "live", width: 480, baseSize: 16,
      avatar: true, baseSizeCase: true, timestamp: true, semantic: true,
      rank: true, sampleKeys: ["identity", "unknown", "text", "normal-gift", "blind-gift", "guard", "sc"],
      ...changes,
    };
    await page.evaluate(options => window.setNativeLayoutCase(options), state);
    await page.locator(`[data-fixture-case="${state.caseId}"]`).waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }

  for (const theme of process.argv.slice(2).length ? process.argv.slice(2) : ["default", "orange", "card", "bubble", "outline"]) {
    await render(theme, { visualModel: { light: {}, dark: {}, common: {
      "all|all|event": { fontFamily: { source: "custom", value: "Arial" } },
      "all|all|giftProfitNegative": { color: { source: "custom", value: "#123456" } },
    } } });
    for (const selector of [".type-chat .username", ".rank-badge", ".medal-level", ".type-superchat .price", ".type-gift .gift-name"]) {
      assert.match(await page.locator(selector).first().evaluate(el => getComputedStyle(el).fontFamily), /Arial/, theme + selector);
    }
    assert.equal(await page.locator(".is-loss").first().evaluate(el => getComputedStyle(el).color), "rgb(18, 52, 86)", theme);
    for (const [width, baseSize, target] of [[480, 16, "live"], [260, 24, "window"]]) {
      await render(theme, { width, baseSize, target, dark: target === "window", sticky: true, sampleKeys: ["honor", "guard", "sc"] });
      const sticky = page.locator(".sticky-area");
      assert.equal(await sticky.locator(".event-sticky").count(), 6);
      assert.equal(await sticky.evaluate(el => parseFloat(getComputedStyle(el).marginLeft)), baseSize / 4);
      if (theme === "outline") {
        const honor = page.locator(".type-guard-honor");
        assert.match(await honor.evaluate(el => getComputedStyle(el).backgroundImage), /linear-gradient/);
        for (const user of await page.locator(".event-list .username").all()) {
          assert.notEqual(await user.evaluate(el => getComputedStyle(el).textShadow), "none");
        }
      }
    }
    if (theme === "default" || theme === "outline") {
      await render(theme, { icons: false, sampleKeys: ["honor"] });
      const columns = await page.locator(".type-guard-honor").evaluate(el => getComputedStyle(el).gridTemplateColumns);
      assert.equal(columns.split(" ").length, 2, theme + " 隐藏成就图标时只保留头像与正文");
    }
    if (theme === "default") {
      await render(theme, { sampleKeys: ["deleted-sc"], customCss: ".event { --event-border-color: #123456; }" });
      assert.equal(await page.locator(".status.deleted").evaluate(el => getComputedStyle(el).borderColor), "rgb(18, 52, 86)");
    }
    if (["orange", "card", "bubble"].includes(theme)) {
      await render(theme, { icons: false, sampleKeys: ["lottery-result", "pocket-result"] });
      for (const title of await page.locator(".result-title").all()) {
        const indent = await title.evaluate(el => {
          const parent = el.parentElement;
          const style = getComputedStyle(parent);
          return el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft)
            - parent.getBoundingClientRect().left - parseFloat(style.borderLeftWidth) - parseFloat(style.paddingLeft);
        });
        assert.ok(Math.abs(indent) < 1, theme + " 关闭图标时开奖标题从正文左侧开始");
      }
    }
    if (theme === "orange") {
      const gifts = ["normal-gift", "free-gift", "blind-gift"];
      for (const options of [{}, { width: 260, baseSize: 24, dark: true }, { customCss: ".type-gift { --gift-icon-size: 96px; }" }]) {
        await render(theme, { sampleKeys: gifts, ...options });
        for (const gift of await page.locator(".event-list .type-gift").all()) {
          const clear = await gift.evaluate(el => {
            const time = el.querySelector(".time").getBoundingClientRect();
            const icon = el.querySelector(".gift-icon").getBoundingClientRect();
            return time.left >= el.getBoundingClientRect().left && (time.right <= icon.left || time.top >= icon.bottom);
          });
          assert.ok(clear, "礼物时间应留在卡片内且不遮挡图片");
        }
      }
      await render(theme, { dark: true, sampleKeys: ["entry", "follow", "like", "share"] });
      for (const row of await page.locator(".type-interaction").all()) {
        const colors = await row.evaluate(el => [
          getComputedStyle(el).backgroundColor, getComputedStyle(el.querySelector(".username")).color,
          getComputedStyle(el.querySelector(".action")).backgroundColor,
        ]);
        assert.deepEqual(colors, Array(3).fill("rgb(50, 115, 105)"), "深色互动沿用舰长身份色");
        assert.equal(await row.locator(".time").evaluate(el => getComputedStyle(el).color), "rgb(238, 238, 238)");
      }
      await render(theme, { icons: false, sampleKeys: ["sc", "normal-gift"], customCss: ".type-gift { --gift-icon-size: 96px; }" });
      const columns = await page.locator(".info").evaluate(el => getComputedStyle(el).gridTemplateColumns);
      assert.equal(columns.split(" ").length, 2, "关闭 SC 图标时只保留头像与用户信息");
      const gap = await page.locator(".gift-normal .content").evaluate(el =>
        parseFloat(getComputedStyle(el).paddingRight) - el.querySelector(".gift-icon").getBoundingClientRect().width);
      assert.equal(gap, 10, "调整礼物尺寸时保留图文间距");
    }
    if (theme === "card" || theme === "orange") {
      await render(theme, {});
      const space = () => page.locator(".gift-normal").evaluate(el =>
        parseFloat(getComputedStyle(el).paddingRight) + parseFloat(getComputedStyle(el.querySelector(".content")).paddingRight));
      const withImage = await space();
      const guardPadding = () => page.locator(".type-guard").evaluate(el => parseFloat(getComputedStyle(el).paddingRight));
      const withGuard = await guardPadding();
      await render(theme, { gifts: false, icons: false, avatar: false });
      assert.equal(await page.locator(".gift-normal .gift-icon").count(), 0);
      assert.ok(await space() < withImage, theme + " 关闭礼物图片应释放右侧空间");
      assert.ok(await guardPadding() < withGuard, theme + " 关闭事件图标应释放右侧空间");
      if (theme === "orange") {
        const offset = await page.locator(".type-superchat .info").evaluate(info =>
          info.querySelector(".user").getBoundingClientRect().left - info.getBoundingClientRect().left - parseFloat(getComputedStyle(info).paddingLeft));
        assert.ok(Math.abs(offset) < 1, "关闭头像后用户名应贴合信息行左侧内边距");
      }
    }
    if (theme === "card") {
      await render(theme, { width: 260, baseSize: 24, icons: false, gifts: false, sampleKeys: ["normal-gift", "blind-gift", "guard"] });
      for (const price of await page.locator(".content > .price").all()) {
        const gap = await price.evaluate(el => el.parentElement.getBoundingClientRect().right - el.getBoundingClientRect().right);
        assert.ok(Math.abs(gap) < 1, "窄幅关闭图片后金额应贴齐正文右侧");
      }
    }
    if (theme === "bubble") {
      await render(theme, { icons: false, sampleKeys: ["lottery-start"] });
      assert.equal(await page.locator(".activity-title").evaluate(el => getComputedStyle(el).paddingLeft), "0px");
      for (const [width, baseSize, position] of [[260, 24, "static"], [480, 16, "absolute"]]) {
        await render(theme, { width, baseSize });
        assert.equal(await page.locator(".type-chat .time").first().evaluate(el => getComputedStyle(el).position), position);
      }
    }
  }
} finally {
  await browser.close();
}
