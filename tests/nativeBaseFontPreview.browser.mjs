import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 14872, strictPort: true }, logLevel: "error" });
const browser = await chromium.launch();
try {
  await server.listen();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(server.resolvedUrls.local[0] + "tests/fixtures/baseCssPreview.html?mode=native");
  const input = page.getByRole("spinbutton", { name: "基准字号", exact: true });
  const savedSize = () => page.evaluate(() => window.baseCssAcceptance.document.settings.display.baseFontSize);
  const preview = async size => {
    await page.waitForFunction(size => {
      const doc = document.querySelector("iframe.isolated-preview-frame")?.contentDocument;
      const row = doc?.querySelector(".event-row.type-chat");
      return row && doc.defaultView.getComputedStyle(row).fontSize === size + "px";
    }, size, { timeout: 5000 });
  };
  await input.waitFor();
  const original = await savedSize();
  await preview(original);
  await input.press("ArrowUp");
  await preview(original + 0.5);
  assert.equal(await savedSize(), original);
  await input.press("Escape");
  await preview(original);
  assert.equal(await input.inputValue(), String(original));

  await input.fill("2");
  assert.equal(await input.inputValue(), "2");
  await input.press("4");
  await preview(24);
  assert.equal(await savedSize(), original);
  await input.press("Enter");
  assert.equal(await savedSize(), 24);
  await input.press("ArrowDown");
  await preview(23.5);
  await input.press("Tab");
  assert.equal(await savedSize(), 23.5);
  await input.fill("32");
  await preview(32);
  await input.fill("");
  await input.press("Tab");
  await preview(23.5);
  assert.equal(await input.inputValue(), "23.5");
  assert.equal(await savedSize(), 23.5);
} finally {
  await browser.close();
  await server.close();
}
