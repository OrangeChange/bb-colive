import { build, preview } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const output = new URL('../docs/local-history/acceptance/laplace-workbench/preview-cost/avatar-visual/', import.meta.url);
await mkdir(output, { recursive: true });
const config = { configFile: false, plugins: [react()], build: { outDir: '.superpowers/avatar-visual', emptyOutDir: false, copyPublicDir: false, rollupOptions: { input: 'tests/fixtures/previewAvatars.html' } }, preview: { port: 1457, host: '127.0.0.1' } };
await build(config); const server = await preview(config);
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const result = [];
try {
  for (const dpr of [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: dpr });
    await page.route('**/media/**', route => route.fulfill({ path: fileURLToPath(new URL('../public' + new URL(route.request().url()).pathname, import.meta.url)) }));
    await page.goto(server.resolvedUrls.local[0] + 'tests/fixtures/previewAvatars.html');
    const avatar = page.locator('[data-testid="optimized"] img'), reference = page.locator('[data-testid="reference"] img');
    await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth > 0));
    const small = await avatar.evaluate(image => ({ url: image.currentSrc, width: image.getBoundingClientRect().width, height: image.getBoundingClientRect().height }));
    assert(small.url.includes('/preview-avatars/')); assert.equal(small.width, 24); assert.equal(small.height, 24);
    assert.equal((await reference.boundingBox()).width, small.width);
    await avatar.screenshot({ path: fileURLToPath(new URL(`optimized-${dpr}.png`, output)) });
    await reference.screenshot({ path: fileURLToPath(new URL(`reference-${dpr}.png`, output)) });
    await avatar.evaluate(image => { image.parentElement.style.setProperty('--avatar-size', '400px'); });
    await page.waitForFunction(() => document.querySelector('[data-testid="optimized"] img').currentSrc.endsWith('/native-static/asset-104.png'));
    result.push({ dpr, small, large: await avatar.evaluate(image => ({ url: image.currentSrc, width: image.getBoundingClientRect().width, height: image.getBoundingClientRect().height })) });
    assert.equal(result.at(-1).large.width, 400);
    await page.close();
  }
  await writeFile(new URL('result.json', output), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); await new Promise(resolve => server.httpServer.close(resolve)); }
