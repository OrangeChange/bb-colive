import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { readFile, readdir } from 'node:fs/promises';

const bundle = await build({ entryPoints: ['tests/fixtures/nativePreviewEnvironment.tsx'], bundle: true, write: false, format: 'iife', jsx: 'automatic', loader: { '.css': 'empty', '.png': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"', '__DANMU_BUILD_ID__': '"preview-acceptance"' } });
const assets = await readdir('dist/assets');
const css = assets.filter(name => /^register-.*\.css$/.test(name)).map(name => `<link rel="stylesheet" href="/dist/assets/${name}">`).join('');
const editorCss = await readFile('src/components/nativeThemeEditor.css', 'utf8');
const server = await createServer({ configFile: false, appType: 'custom', server: { port: 14863, strictPort: true, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, logLevel: 'error' });
server.middlewares.use('/preview-environment', (_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(`<!doctype html><html><head>${css}<style>${editorCss}</style></head><body><div id="root"></div></body></html>`);
});
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.setDefaultTimeout(10000);
  const image = await readFile('public/media/style-preview-small-emote.png');
  await page.route('**/*', route => route.request().resourceType() === 'image'
    ? route.fulfill({ contentType: 'image/png', body: image })
    : route.request().url().startsWith('https:') ? route.abort() : route.continue());
  page.on('pageerror', error => console.error(error.stack));
  await page.goto('http://localhost:14863/preview-environment', { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const preview = page.frameLocator('#preview iframe');
  await page.waitForTimeout(1000);
  await preview.locator('.event').first().waitFor({ state: 'attached' });
  assert.equal(await preview.locator('html').evaluate(node => node.ownerDocument.compatMode), 'CSS1Compat');
  let cases = 0;
  const measure = root => [...root.querySelectorAll('.event:not(.event-sticky)')].map(node => {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    return { width: box.width, height: box.height, font: style.fontFamily, size: style.fontSize, color: style.color };
  });
  for (const theme of ['native-default', 'native-card', 'native-bubble', 'native-outline', 'native-orange']) {
    for (const [width, font] of [[480, 16], [260, 24]]) for (const dark of [false, true]) {
      await page.evaluate(state => window.setPreviewEnvironment(state), { theme, width, font, dark });
      await page.waitForTimeout(150);
      const loadImages = root => Promise.all([...root.querySelectorAll('img')].map(image => {
        image.loading = 'eager';
        return image.decode().catch(() => {});
      }));
      await page.locator('#actual').evaluate(loadImages);
      await preview.locator('body').evaluate(loadImages);
      await page.evaluate(() => document.fonts.ready);
      await preview.locator('html').evaluate(node => node.ownerDocument.fonts.ready);
      await page.waitForTimeout(100);
      const actual = await page.locator('#actual').evaluate(measure);
      const rendered = await preview.locator('body').evaluate(measure);
      const differences = rendered.flatMap((row, index) => JSON.stringify(row) === JSON.stringify(actual[index]) ? [] : [{ index, actual: actual[index], preview: row }]);
      assert.equal(differences.length, 0, JSON.stringify({ theme, width, font, dark, differences }));
      cases += actual.length;
    }
  }
  for (const context of ['live', 'window-pay', 'obs', 'review']) {
    await page.evaluate(context => window.setPreviewTranslation(context), context);
    await preview.locator(`[data-preview-context="${context}"]`).waitFor();
    assert.equal(await preview.locator('.guard-name').first().innerText(), context === 'live' ? '舰长' : 'Captain', context);
  }
  console.log(JSON.stringify({ cases, standardDocument: true, geometryAndTypographyMatch: true }));
} finally {
  await browser.close();
  await server.close();
}
