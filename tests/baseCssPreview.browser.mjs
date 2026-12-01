import assert from "node:assert/strict";
import {chromium} from "playwright";
const browser = await chromium.launch({headless: true});
try {
  for (const mode of ["native", "laplace"]) {
    const page = await browser.newPage({viewport: {width: 1500, height: 1000}});
    await page.goto(`${process.env.BASE_CSS_TEST_URL || "http://127.0.0.1:1447"}/tests/fixtures/baseCssPreview.html?mode=${mode}`);
    const openBase = async () => {
      await page.getByRole("tab", {name: "高级编辑", exact: true}).click();
      await page.getByRole("button", {name: "编辑基础 CSS", exact: true}).click();
      await page.locator('.monaco-editor textarea').waitFor();
    };
    const code = () => page.evaluate(async () => {
      const monaco = await (await import("/src/components/nativeMonacoLoader.ts")).loadNativeMonaco();
      return monaco.editor.getEditors()[0].getValue();
    });
    const edit = () => page.evaluate(async () => {
      const monaco = await (await import("/src/components/nativeMonacoLoader.ts")).loadNativeMonaco();
      const editor = monaco.editor.getEditors()[0];
      if (editor.getOption(monaco.editor.EditorOption.readOnly)) throw Error("基础CSS仍为只读");
      editor.setValue(editor.getValue() + "\n.event { --temporary-preview-test: active; }\n");
    });
    await openBase();
    const original = await code();
    await edit();
    assert.match(await code(), /--temporary-preview-test/);
    const preview = await page.locator(mode === "native" ? "iframe.isolated-preview-frame" : "iframe.laplace-renderer-frame").elementHandle().then(element => element.contentFrame());
    await preview.waitForFunction(() => [...document.querySelectorAll(".event")].some(element => getComputedStyle(element).getPropertyValue("--temporary-preview-test").trim() === "active"));
    await page.locator('.monaco-editor textarea').press("Control+s");
    assert.equal(await page.evaluate(() => window.baseCssAcceptance.writes.length), 0);
    await page.getByRole("button", {name: "应用", exact: true}).click();
    await page.getByRole("button", {name: "另存为", exact: true}).click();
    await page.getByRole("button", {name: "导出 CSS", exact: true}).click();
    await page.getByRole("menuitem", {name: "完整 CSS", exact: true}).click();
    const state = await page.evaluate(() => ({document: window.baseCssAcceptance.document, writes: window.baseCssAcceptance.writes}));
    assert.equal(state.document.styles.baseCss, original);
    assert.equal(state.writes.length, 3);
    for (const document of state.writes) assert.equal(document.styles.baseCss, original);
    await page.getByRole("button", {name: "返回样式", exact: true}).click();
    await page.getByRole("button", {name: "重新编辑", exact: true}).click();
    await openBase();
    assert.equal(await code(), original);
    await edit();
    await page.getByRole("button", {name: "切换编辑器可见状态", exact: true}).click();
    await page.getByRole("button", {name: "切换编辑器可见状态", exact: true}).click();
    await page.locator('.monaco-editor textarea').waitFor();
    assert.equal(await code(), original);
    console.log(`${mode}：基础CSS可编辑，应用及另存为不保存临时内容，退出与切换页面后恢复。`);
    await page.close();
  }
} finally {await browser.close();}
