import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { readFile, readdir } from 'node:fs/promises';

const bundle = await build({ entryPoints: ['tests/fixtures/nativePreviewEnvironment.tsx'], bundle: true, write: false, format: 'iife', jsx: 'automatic', loader: { '.css': 'empty', '.png': 'dataurl', '.webp': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"', '__DANMU_BUILD_ID__': '"preview-acceptance"' } });
const assets = await readdir('dist/assets');
const css = assets.filter(name => /^register-.*\.css$/.test(name)).map(name => `<link rel="stylesheet" href="/dist/assets/${name}">`).join('');
const editorCss = await readFile('src/components/nativeThemeEditor.css', 'utf8');
const baseCss = await readFile('src/themes/nativeDefaultStyle.generated.css', 'utf8');
const translationCss = await readFile('src/translation/translation.css', 'utf8');
const server = await createServer({ configFile: false, appType: 'custom', server: { port: 14863, strictPort: true, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, logLevel: 'error' });
server.middlewares.use('/preview-environment', (_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(`<!doctype html><html><head><style>@layer properties, theme, utilities, base, default, config, custom;</style>${css}<style>${editorCss}</style><style>${baseCss}</style><style>${translationCss}</style></head><body><div id="root"></div></body></html>`);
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
  async function waitForContent() {
    const loadImages = root => Promise.all([...root.querySelectorAll('img')].map(image => {
      image.loading = 'eager';
      return image.decode().catch(() => {});
    }));
    await page.locator('#actual').evaluate(loadImages);
    await preview.locator('body').evaluate(loadImages);
    await page.evaluate(() => document.fonts.ready);
    await preview.locator('html').evaluate(node => node.ownerDocument.fonts.ready);
    await page.waitForTimeout(100);
  }
  let cases = 0;
  const measure = root => [...root.querySelectorAll('.event:not(.event-sticky)')].map(node => {
    const box = node.getBoundingClientRect(), style = getComputedStyle(node);
    return { width: box.width, height: box.height, font: style.fontFamily, size: style.fontSize, color: style.color, padding: style.padding, lineHeight: style.lineHeight };
  });
  for (const root of [page.locator('#actual'), preview.locator('body')]) {
    await root.evaluate(node => Promise.all([...node.querySelectorAll('img')].map(image => {
      image.loading = 'eager';
      return image.decode().catch(() => {});
    })));
  }
  await page.evaluate(() => document.fonts.ready);
  await preview.locator('html').evaluate(node => node.ownerDocument.fonts.ready);
  assert.deepEqual(await preview.locator('body').evaluate(measure), await page.locator('#actual').evaluate(measure), 'initial preview layout');
  for (const theme of ['native-default', 'native-card', 'native-bubble', 'native-outline', 'native-orange', 'native-sound', 'native-sticker']) {
    for (const [width, font] of [[480, 16], [260, 24]]) for (const dark of [false, true]) {
      await page.evaluate(state => window.setPreviewEnvironment(state), { theme, width, font, dark });
      await page.waitForTimeout(150);
      await waitForContent();
      const actual = await page.locator('#actual').evaluate(measure);
      assert.deepEqual(await page.locator('#interactive-reply').evaluate(measure), await page.locator('#passive-reply').evaluate(measure), `reply: ${theme}/${width}/${dark}`);
      const rendered = await preview.locator('body').evaluate(measure);
      const differences = rendered.flatMap((row, index) => JSON.stringify(row) === JSON.stringify(actual[index]) ? [] : [{ index, actual: actual[index], preview: row }]);
      assert.equal(differences.length, 0, JSON.stringify({ theme, width, font, dark, differences }));
      if (theme === 'native-sound' || theme === 'native-sticker') {
        const follow = preview.locator('.event-row.type-interaction').filter({ hasText: '特别关注了主播' }).first();
        const alignment = await follow.evaluate(row => {
          const name = row.querySelector('.username');
          const firstLine = selector => row.querySelector(selector).getClientRects()[0].top;
          return {
            fullName: name.clientWidth > 0 && name.scrollWidth <= name.clientWidth,
            offset: firstLine('.username-text') - firstLine('.action'),
            overflow: row.scrollWidth > row.clientWidth,
          };
        });
        assert.deepEqual(alignment, { fullName: true, offset: 0, overflow: false }, `${theme}/${width}/${dark}`);
        const count = preview.locator('.repeat-count').first();
        assert.equal(await count.evaluate(node => {
          node.style.setProperty('--price-font-size', '27px');
          node.style.setProperty('--count-font-size', '17px');
          const size = getComputedStyle(node).fontSize;
          node.style.removeProperty('--price-font-size');
          node.style.removeProperty('--count-font-size');
          return size;
        }), '17px');
        const profitColor = selector => preview.locator('.event-row .blind-profit.' + selector).first()
          .evaluate(node => getComputedStyle(node).color);
        assert.notEqual(await profitColor('is-gain'), await profitColor('is-loss'), theme);
        for (const result of ['lottery-result', 'redpocket-result']) {
          const list = preview.locator('.' + result + ' .winner-list').first();
          await list.locator('summary').evaluate(button => button.click());
          await list.locator('.winner-avatar').first().waitFor({ state: 'visible' });
          assert.ok(await list.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
          await list.locator('summary').evaluate(button => button.click());
        }
      }
      if (theme === 'native-sound') {
        const guard = preview.locator('.event-row.type-guard').first();
        assert.equal(await guard.locator('.guard-purchase-icon').evaluate(icon => getComputedStyle(icon).color),
          await guard.locator('.guard-name').evaluate(name => getComputedStyle(name).color));
        const ship = preview.locator('.type-guard-honor svg.honor-icon').first();
        assert.equal(await ship.evaluate(icon => icon.getBoundingClientRect().width), font * 2);
        if (width === 480) {
          for (const type of ['lottery-start', 'redpocket-start', 'lottery-result', 'redpocket-result']) {
            const gap = await preview.locator(`.event-row.${type}`).first().evaluate(row => {
              const title = row.querySelector('.activity-title, .result-title, .user').getBoundingClientRect();
              const status = row.querySelector('.activity-status, .winner-list-toggle').getBoundingClientRect();
              return status.left - title.right;
            });
            assert.ok(Math.abs(gap - font * 6 / 16) < 1, `${type} gap: ${gap}`);
          }
        }
        const guardLine = preview.locator('.type-guard .info .rail').first();
        assert.ok(await guardLine.evaluate(el => el.getBoundingClientRect().width) >= font * 22 / 16);
        const rail = await preview.locator('.type-gift .info:has(.rail)').first().evaluate(info => ({
          width: info.clientWidth, content: info.scrollWidth, line: !!info.querySelector('svg.ink'),
          price: !!info.querySelector('.price'), time: !!info.querySelector('time'),
        }));
        assert.ok(rail.line && rail.price && rail.time && rail.content <= rail.width + 1, JSON.stringify(rail));
      }
      if (theme === 'native-sticker') {
        const chat = preview.locator('.event-row.type-chat:has(.message)').first();
        assert.equal(await chat.locator('.username').count(), 0);
        const gift = preview.locator('.event-row.type-gift').first();
        assert.equal(await gift.locator('.info > .price').count(), 1);
        assert.equal(await gift.locator('.content > .gift-icon').count(), 1);
      }
      if (theme === 'native-bubble') {
        const timeWithinCard = await page.locator('#actual .type-unknown').first().evaluate(node => {
          const card = node.getBoundingClientRect(), time = node.querySelector('.time').getBoundingClientRect();
          return time.left >= card.left && time.right <= card.right && time.bottom <= card.bottom;
        });
        assert.equal(timeWithinCard, true, `unknown time: ${width}/${font}/${dark}`);
      }
      cases += actual.length;
    }
  }
  await page.setViewportSize({ width: 2120, height: 800 });
  const { defaultArrangement } = await import('../src/events/eventArrangement.ts');
  for (const theme of ['native-sound', 'native-sticker']) {
    for (const animation of ['none', 'fade']) {
      await page.emulateMedia({ reducedMotion: animation === 'none' ? 'no-preference' : 'reduce' });
      await page.evaluate(state => window.setPreviewEnvironment(state), {
        theme, width: 1000, font: 16, dark: false,
        arrangement: { ...defaultArrangement, mode: 'random', animation, limit: 1 },
        playback: { playing: false, speed: 1, preferTheme: true },
      });
      const names = await preview.locator('.random-event-list .event-row').first().evaluate(row =>
        [row, ...row.querySelectorAll('*')].flatMap(part => [null, '::before', '::after'].map(pseudo =>
          part.ownerDocument.defaultView.getComputedStyle(part, pseudo).animationName)));
      assert.deepEqual([...new Set(names)], ['none'], theme + '/' + animation);
      await page.evaluate(() => window.setPreviewEnvironment({ theme: 'native-default', width: 480, font: 16, dark: false }));
      await preview.locator('.random-event-list').waitFor({ state: 'detached' });
    }
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const [theme, animation, preferTheme] of [['native-sound', 'slide', false], ['native-sticker', 'lift', true]]) {
    const arrangement = { ...defaultArrangement, mode: 'random', animation, limit: 1, seconds: 1.5 };
    const setPlayback = (playing, speed) => page.evaluate(state => window.setPreviewEnvironment(state), {
      theme, width: 1000, font: 16, dark: false, arrangement, playback: { playing, speed, preferTheme },
    });
    await setPlayback(false, 1);
    const row = preview.locator('.random-event-list .event-row-slot').first();
    await row.waitFor({ state: 'attached' });
    const entry = await row.evaluate(node => node.getAnimations({ subtree: true }).map(a =>
      [a.animationName ?? a.transitionProperty ?? 'movement', a.playbackRate]));
    assert.ok(entry.every(([, rate]) => rate === 0));
    if (preferTheme) {
      assert.ok(entry.some(([name]) => name === 'sticker-in'));
      assert.ok(entry.some(([name]) => name === 'movement'));
    } else {
      assert.ok(entry.some(([name]) => name === 'transform'));
      assert.ok(entry.some(([name]) => name === 'sound-line'));
      assert.ok(!entry.some(([name]) => name === 'sound-in'));
    }
    await setPlayback(true, 0.5);
    await page.evaluate(() => {
      const node = document.querySelector('#preview iframe').contentDocument.querySelector('.random-event-list .event-row-slot');
      const row = node.firstElementChild;
      window.exitResult = null;
      const watch = new MutationObserver(() => {
        if (!node.classList.contains('display-window-event-removing')) return;
        watch.disconnect();
        const exit = row.getAnimations().find(a => a.transitionProperty === 'opacity' || a.animationName === 'sticker-lift');
        if (!exit) return;
        const result = { rate: exit.playbackRate, opacity: Number(getComputedStyle(row).opacity) };
        exit.finished.then(() => window.exitResult = result, () => window.exitResult = 'cancelled');
      });
      watch.observe(node, { attributes: true, attributeFilter: ['class'] });
    });
    await setPlayback(true, 3);
    await page.waitForFunction(() => {
      const [first, second] = document.querySelector('#preview iframe').contentDocument.querySelectorAll('.random-event-list .event-row-slot');
      return !first.offsetWidth && second.offsetWidth;
    });
    const result = await page.evaluate(() => window.exitResult);
    assert.equal(result?.rate, 3, JSON.stringify(result));
    assert.ok(result.opacity > 0);
    await page.evaluate(() => window.setPreviewEnvironment({ theme: 'native-default', width: 480, font: 16, dark: false }));
    await preview.locator('.random-event-list').waitFor({ state: 'detached' });
  }
  for (const theme of ['native-sound', 'native-sticker']) {
    const arrangement = { ...defaultArrangement, mode: 'random', limit: 6, maxWidth: 240 };
    await page.evaluate(state => window.setPreviewEnvironment(state), { theme, width: 1000, font: 16, dark: false, arrangement });
    await waitForContent();
    assert.equal(await preview.locator('.sticky-area').count(), 0);
    const boxes = await preview.locator('.random-event-list').evaluate(root => {
      const frame = root.getBoundingClientRect();
      return [...root.children].filter(row => row.offsetWidth).map(row => {
        const rect = row.getBoundingClientRect();
        return { left: rect.left - frame.left, right: rect.right - frame.left, top: rect.top - frame.top, bottom: rect.bottom - frame.top };
      });
    });
    assert.ok(boxes.length > 0 && boxes.length <= arrangement.limit);
    for (const [i, box] of boxes.entries()) {
      assert.ok(box.right - box.left <= arrangement.maxWidth);
      assert.ok(box.left >= 0 && box.right <= 1000 && (box.right <= 380 || box.left >= 620));
      assert.ok(box.top >= 0 && box.bottom <= 700);
      assert.ok(boxes.slice(0, i).every(b => box.right <= b.left || box.left >= b.right || box.top >= b.bottom || box.bottom <= b.top));
    }
  }
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.evaluate(() => window.setPreviewEnvironment({ theme: 'native-outline', width: 480, font: 16, dark: false }));
  await page.waitForTimeout(150);
  const names = await page.locator('#actual .username:has(.username-text)').evaluateAll(nodes => nodes.map(node => ({ tag: node.tagName, shadow: getComputedStyle(node).textShadow, textShadow: getComputedStyle(node.querySelector('.username-text')).textShadow })));
  assert.ok(names.length > 0);
  assert.ok(names.every(name => name.tag === 'SPAN' && name.shadow !== 'none' && name.textShadow === name.shadow), 'all event usernames inherit outline');
  const username = page.locator('#paid-user-probe .username');
  await username.click();
  await username.press('Enter');
  await username.press('Space');
  assert.equal(await page.evaluate(() => window.usernameActivated), 3);
  for (const [width, font] of [[480, 16], [260, 24]]) {
    await page.evaluate(state => window.setPreviewEnvironment(state), { theme: 'native-card', width, font, dark: false });
    await page.waitForTimeout(150);
    for (const type of ['gift', 'guard']) {
      const placement = await page.locator(`#actual .type-${type}`).first().evaluate(node => {
        const icon = node.querySelector('.content > .gift-icon, .content > .guard-purchase-icon');
        const price = node.querySelector('.content > .price');
        const box = node.getBoundingClientRect(), i = icon.getBoundingClientRect(), p = price.getBoundingClientRect();
        return { positioned: p.left > box.left + box.width / 3 && i.left > p.left, inside: i.right <= box.right && p.left >= box.left, ordered: p.right <= i.left };
      });
      assert.deepEqual(placement, { positioned: true, inside: true, ordered: true }, `${type} right column ${width}`);
    }
  }
  await page.evaluate(() => window.setPreviewEnvironment({ theme: 'native-outline', width: 480, font: 16, dark: false }));
  await page.waitForTimeout(150);
  const retryShadow = await page.locator('#actual .event').first().evaluate(node => {
    const button = document.createElement('button'); button.className = 'event-resource-retry'; button.textContent = '表情'; node.append(button);
    const matches = getComputedStyle(button).textShadow === getComputedStyle(node).textShadow && getComputedStyle(button).textShadow !== 'none'; button.remove(); return matches;
  });
  assert.equal(retryShadow, true, 'resource retry inherits outline');
  const reply = page.locator('#interactive-reply .reply');
  await reply.click();
  await reply.press('Enter');
  await reply.press('Space');
  assert.equal(await page.evaluate(() => window.replyActivated), 3);
  for (const theme of ['native-default', 'native-bubble']) for (const zoom of [1.25, 1.5]) for (const width of [260, 398]) {
    await page.evaluate(state => window.setPreviewEnvironment(state), { theme, width, font: 24, dark: false });
    await page.locator('#actual').evaluate((node, zoom) => { node.style.zoom = String(zoom); }, zoom);
    await page.locator('#preview').evaluate((node, width) => { node.style.width = `${width}px`; }, width * zoom);
    await preview.locator('.isolated-preview-root').evaluate((node, zoom) => { node.style.zoom = String(zoom); }, zoom);
    await waitForContent();
    const actual = await page.locator('#actual').evaluate(measure);
    const rendered = await preview.locator('body').evaluate(measure);
    const differences = rendered.flatMap((row, index) => Math.abs(actual[index].height - row.height) < .1 && Math.abs(actual[index].width - row.width) < .1 ? [] : [{ index, actual: actual[index], preview: row }]);
    assert.equal(differences.length, 0, JSON.stringify({ theme, zoom, width, differences }));
  }
  await page.locator('#actual').evaluate(node => { node.style.zoom = ''; });
  await page.locator('#preview').evaluate(node => { node.style.width = '260px'; });
  await preview.locator('.isolated-preview-root').evaluate(node => { node.style.zoom = ''; });
  await page.setViewportSize({ width: 2120, height: 800 });
  await page.evaluate(state => window.setPreviewEnvironment(state), {
    theme: 'native-sound', width: 1000, font: 16, dark: false,
    arrangement: { ...defaultArrangement, mode: 'random', limit: 6 },
  });
  await waitForContent();
  const chat = page.locator('#actual .random-event-list .type-chat:visible').first();
  const before = await chat.boundingBox();
  assert.ok(before);
  await page.evaluate(() => window.setPreviewBilingual());
  await chat.locator('.translation').waitFor();
  await waitForContent();
  assert.ok((await chat.boundingBox()).height > before.height);
  const rows = await page.locator('#actual .random-event-list').evaluate(list =>
    [...list.children].filter(row => row.offsetWidth).map(row => row.getBoundingClientRect().toJSON()));
  for (const [index, row] of rows.entries()) {
    assert.ok(rows.slice(0, index).every(other => row.right <= other.left || row.left >= other.right ||
      row.bottom <= other.top || row.top >= other.bottom), '译文到达后事件应避让');
  }
  await page.setViewportSize({ width: 1200, height: 800 });
  for (const theme of ['native-default', 'native-card', 'native-bubble', 'native-outline', 'native-orange', 'native-sound', 'native-sticker']) {
    for (const [width, font] of [[480, 16], [260, 24]]) {
      await page.evaluate(state => window.setPreviewEnvironment(state), { theme, width, font, dark: false });
      await page.waitForTimeout(150);
      const sizes = await page.locator('#actual .event-row.type-superchat').first().evaluate(row => {
        const info = row.querySelector(':scope > .info');
        const probe = document.createElement('span');
        probe.style.cssText = 'position:absolute;width:calc(var(--1px) * 16)';
        const measure = parent => {
          parent.append(probe);
          return probe.getBoundingClientRect().width;
        };
        const local = info.style.getPropertyValue('--event-font-size');
        info.style.setProperty('--event-font-size', '20px');
        const result = [measure(row), measure(info), measure(row.querySelector(':scope > .content'))];
        info.style.setProperty('--event-font-size', local);
        probe.remove();
        return result;
      });
      assert.deepEqual(sizes, [font, 20, font], theme + ' 信息行独立缩放');
      for (const type of ['chat', 'superchat']) {
        const lines = await page.locator(`#actual .type-${type} .translation`).first().evaluate(node => ({
          size: parseFloat(getComputedStyle(node).fontSize),
          translated: getComputedStyle(node).lineHeight,
          original: getComputedStyle(node.parentElement.querySelector('.message')).lineHeight,
        }));
        if (theme === 'native-sound' || theme === 'native-sticker') {
          assert.equal(lines.size, font * 14 / 16);
          assert.ok(Math.abs(parseFloat(lines.translated) - lines.size * 1.4) < 0.1, `translation: ${theme}/${width}/${type}`);
        } else assert.equal(lines.translated, lines.original, `bilingual line height: ${theme}/${width}/${type}`);
        assert.equal(await preview.locator(`.type-${type} .translation`).first().evaluate(node => getComputedStyle(node).lineHeight), lines.translated);
      }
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
