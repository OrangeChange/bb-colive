import { chromium } from 'playwright';
import { mkdir, writeFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const base = process.env.LAPLACE_VALIDATION_URL || 'http://127.0.0.1:1441';
const output = new URL('../docs/local-history/acceptance/laplace-shared-feed-optimized/', import.meta.url);
await mkdir(output, { recursive: true });
const launch = () => chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function dimensions(page) {
  return page.locator('[data-laplace-shared-feed]').evaluateAll(hosts => hosts.map(host => {
    const area = host.shadowRoot.querySelector('.event-area');
    const body = host.shadowRoot.querySelector('.laplace-body');
    return { host: [host.clientWidth, host.clientHeight], content: [body.clientWidth, body.clientHeight], area: [area.clientWidth, area.clientHeight], rows: host.shadowRoot.querySelectorAll('.event-row-slot').length };
  }));
}
async function drag(page, name, dx, dy) {
  const box = await page.getByRole('separator', { name, exact: true }).boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up();
  await pause(200);
}
async function acceptance() {
  const browser = await launch();
  const result = { errors: [], themes: [] };
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    page.setDefaultTimeout(6000);
    page.setDefaultNavigationTimeout(30000);
    await page.addInitScript(() => {
      window.validationCloneCount = 0;
      window.validationProjectedIds = new Set();
      const clone = window.structuredClone.bind(window);
      window.structuredClone = (...args) => {
        window.validationCloneCount++;
        if (/^event-\d+$/.test(args[0]?.id)) window.validationProjectedIds.add(args[0].id);
        return clone(...args);
      };
    });
    page.on('pageerror', error => result.errors.push(error.message));
    await page.goto(`${base}/laplace-feed.html?mode=shared&theme=simple&count=10000`);
    await page.locator('.event--gift').last().waitFor(); await pause(1200);
    result.initialClones = await page.evaluate(() => window.validationCloneCount);
    result.initialProjectedEvents = await page.evaluate(() => window.validationProjectedIds.size);
    assert(result.initialProjectedEvents > 0 && result.initialProjectedEvents < 10000, '初始呈现不应投影所有历史事件');
    assert.equal(await page.locator('iframe').count(), 0);
    const selectedThemes = process.argv.includes('--all-themes')
      ? (await readdir(new URL('../public/laplace/templates/', import.meta.url))).filter(name => name.endsWith('.css')).map(name => name.slice(0, -4))
      : ['simple', 'bubble-next'];
    for (const theme of selectedThemes) {
      await page.getByLabel('主题', { exact: true }).selectOption(theme); await pause(1200);
      const sizes = await dimensions(page);
      assert.equal(sizes.length, 5);
      for (const size of sizes) { assert(size.host[0] > 600); assert(Math.abs(size.content[1] - size.area[1]) <= 1); assert(size.rows < 60); }
      const positions = await page.locator('[data-laplace-shared-feed]').evaluateAll(hosts => hosts.map(host => ({
        marked: host.shadowRoot.querySelectorAll('.event[data-laplace-position~="p0"]').length,
        rows: [...host.shadowRoot.querySelectorAll('.event-row-slot')].slice(-2).map(row => row.querySelector('.event').getAttribute('data-laplace-position')),
      })));
      if (['simple', 'bubble-next'].includes(theme)) for (const position of positions) { assert.equal(position.marked, 2); assert(position.rows.every(value => value?.includes('p0'))); }
      await page.screenshot({ path: new URL(`shared-${theme}.png`, output).pathname.replace(/^\/(\w:)/, '$1') });
      const source = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
      await source.goto(`${base}/laplace-feed.html?mode=iframe&theme=${theme}&count=10000`);
      await source.locator('iframe').last().waitFor(); await pause(1600);
      assert.equal(source.frames().length, 6);
      await source.screenshot({ path: new URL(`iframe-${theme}.png`, output).pathname.replace(/^\/(\w:)/, '$1') });
      result.themes.push({ theme, sizes, frames: source.frames().length });
      await source.close();
    }
    await page.locator('.event-menu-trigger').last().click();
    const beforeFavoriteClones = await page.evaluate(() => window.validationCloneCount);
    await page.getByRole('menuitem', { name: '收藏事件', exact: true }).click();
    assert.match(await page.getByRole('status').innerText(), /已收藏1条/);
    assert.equal(await page.evaluate(() => window.validationCloneCount), beforeFavoriteClones, '收藏不应重新复制事件呈现数据');
    result.favorite = true;
    await page.locator('.event-menu-trigger').last().click();
    await page.getByRole('menuitem', { name: '标记事件', exact: true }).click();
    await page.locator('.event-menu-trigger').last().click();
    assert.equal(await page.getByRole('menuitem', { name: '取消标记', exact: true }).count(), 1);
    await page.keyboard.press('Escape'); result.mark = true;
    await page.getByRole('region', { name: '礼物', exact: true }).locator('.username').last().click();
    assert.match(await page.getByRole('status').innerText(), /筛选：/); result.username = true;
    await page.getByRole('checkbox', { name: '互动', exact: true }).uncheck();
    assert.equal((await dimensions(page)).length, 4);
    await page.getByRole('checkbox', { name: '互动', exact: true }).check();
    assert.equal((await dimensions(page)).length, 5); result.visibility = true;
    await drag(page, '调整左右区域宽度', 140, 0);
    await drag(page, '调整弹幕与互动区域高度', 0, -100);
    result.resized = await dimensions(page);
    assert(result.resized[0].host[0] > 800);
    assert(result.resized[0].host[1] < 400);
    for (const size of result.resized) assert(Math.abs(size.content[1] - size.area[1]) <= 1);
    const area = page.locator('.event-area').first();
    await area.hover(); await page.mouse.wheel(0, -800); await pause(500);
    const before = await area.evaluate(e => ({ top: e.scrollTop, height: e.scrollHeight, viewport: e.clientHeight }));
    assert(before.top + before.viewport < before.height - 100);
    await page.getByRole('button', { name: '追加100条', exact: true }).click(); await pause(500);
    const after = await area.evaluate(e => e.scrollTop);
    assert(Math.abs(after - before.top) < 5);
    result.readingAnchor = { before: before.top, after };
    const retainedRow = await page.locator('.event--gift').last().elementHandle();
    const beforeSchemeClones = await page.evaluate(() => window.validationCloneCount);
    await page.getByRole('button', { name: '切换明暗', exact: true }).click(); await pause(800);
    assert(await retainedRow.evaluate(e => e.isConnected), '明暗切换应保留已挂载事件');
    assert.equal(await page.evaluate(() => window.validationCloneCount), beforeSchemeClones, '明暗切换不应重新复制事件');
    assert.equal(await page.locator('[data-laplace-shared-feed]').first().evaluate(e => e.shadowRoot.querySelector('.laplace-body').dataset.theme), 'dark');
    result.dark = true;
    await page.getByRole('button', { name: '切换方向', exact: true }).click(); await pause(800);
    const ordered = await page.locator('.event-area').first().locator('.event-row-slot').evaluateAll(rows => rows.map(row => Number(row.dataset.eventId.match(/event-(\d+)/)?.[1])));
    assert(ordered.length > 1 && ordered.every((id, index) => index === 0 || id < ordered[index - 1]));
    await area.hover(); await page.mouse.wheel(0, -10000000); await pause(800);
    assert((await area.evaluate(e => e.scrollTop)) < 1);
    assert.equal(await area.locator('.event-row-slot').first().getAttribute('data-index'), '0');
    result.direction = { descending: true, latestAtTop: true, rows: ordered };
    await page.screenshot({ path: new URL('shared-resized-dark.png', output).pathname.replace(/^\/(\w:)/, '$1') });
    assert.deepEqual(result.errors, []);
    console.log(JSON.stringify(result));
  } catch (error) { result.failure = error.stack; console.error(error); process.exitCode = 1; }
  finally { await writeFile(new URL('acceptance.json', output), JSON.stringify(result, null, 2)); await browser.close(); }
}
async function benchmark() {
  const results = [];
  for (const theme of ['simple', 'bubble-next']) for (let round = 1; round <= 3; round++) for (const mode of ['native', 'iframe', 'shared']) {
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
      await page.goto(`${base}/laplace-feed.html?mode=${mode}&theme=${theme}&count=10000`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.feedValidation?.events() === 10000); await pause(1600);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Performance.enable'); await cdp.send('HeapProfiler.collectGarbage');
      const before = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      for (let n = 0; n < 10; n++) { await page.evaluate(() => window.feedValidation.append(100)); await pause(200); }
      await pause(600);
      const after = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      await cdp.send('HeapProfiler.collectGarbage');
      const heap = await cdp.send('Runtime.getHeapUsage');
      const dom = await cdp.send('Memory.getDOMCounters');
      const browserCdp = await browser.newBrowserCDPSession();
      const processes = (await browserCdp.send('SystemInfo.getProcessInfo')).processInfo;
      const pids = processes.map(p => p.id).join(',');
      const memory = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-Process -Id ${pids} | Select-Object Id,WorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress`], { encoding: 'utf8' }));
      const totals = [memory].flat().reduce((a, p) => ({ workingSet: a.workingSet + p.WorkingSet64, privateBytes: a.privateBytes + p.PrivateMemorySize64 }), { workingSet: 0, privateBytes: 0 });
      const processMemory = [memory].flat().map(item => ({ type: processes.find(process => process.id === item.Id)?.type, workingSet: item.WorkingSet64, privateBytes: item.PrivateMemorySize64 }));
      const row = { theme, mode, round, frames: page.frames().length, events: await page.evaluate(() => window.feedValidation.events()), heap, dom, processMemory, ...totals, taskMs: (after.TaskDuration - before.TaskDuration) * 1000, scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000, layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000 };
      results.push(row); console.log(JSON.stringify(row));
      await writeFile(new URL('benchmark.json', output), JSON.stringify(results, null, 2));
    } finally { await browser.close(); }
  }
}
async function presentation() {
  const browser = await launch(), results = [];
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const snapshot = element => {
    const style = getComputedStyle(element), rect = element.getBoundingClientRect();
    return { width: rect.width, height: rect.height, font: style.font, color: style.color, background: style.backgroundColor, padding: style.padding, margin: style.margin };
  };
  try {
    const selected = process.argv.find(value => value.startsWith('--themes='))?.slice(9).split(',');
    const themes = selected || (process.argv.includes('--all-themes')
      ? (await readdir(new URL('../public/laplace/templates/', import.meta.url))).filter(name => name.endsWith('.css')).map(name => name.slice(0, -4))
      : ['simple', 'bubble-next']);
    const cases = themes.flatMap(theme => ['light', 'dark'].map(scheme => ({ theme, scheme, scale: 1 })));
    cases.push(...['simple', 'bubble-next'].map(theme => ({ theme, scheme: 'light', scale: 1.25 })));
    for (const { theme, scheme, scale } of cases) {
      const shared = await context.newPage();
      const source = await context.newPage();
      const comparisons = [];
      let failure;
      try {
      const suffix = `theme=${theme}&scheme=${scheme}&scale=${scale}&count=1000`;
      await shared.goto(`${base}/laplace-feed.html?mode=shared&${suffix}`, { waitUntil: 'domcontentloaded' });
      await source.goto(`${base}/laplace-feed.html?mode=iframe&${suffix}`, { waitUntil: 'domcontentloaded' });
      await shared.locator('.event--gift').last().waitFor(); await pause(1600);
      await Promise.allSettled([shared.waitForLoadState('networkidle', { timeout: 15000 }), source.waitForLoadState('networkidle', { timeout: 15000 })]);
      await Promise.all([shared.evaluate(() => document.fonts.ready.then(() => null)), ...source.frames().slice(1).map(frame => frame.evaluate(() => document.fonts.ready.then(() => null)))]);
      for (const [index, selector] of ['.event--message', '.event--interaction', '.event--gift', '.event--superchat', '.event--toast'].entries()) {
        const actual = await shared.locator(selector).last().evaluate(snapshot);
        const expected = await source.frames()[index + 1].locator(selector).last().evaluate(snapshot);
        const frameElement = await source.frames()[index + 1].frameElement();
        const frameScale = await frameElement.evaluate(e => e.getBoundingClientRect().width / parseFloat(getComputedStyle(e).width));
        expected.width *= frameScale; expected.height *= frameScale;
        comparisons.push({ selector, actual, expected });
        for (const property of ['width', 'height']) assert(Math.abs(actual[property] - expected[property]) < 1, `${theme} ${selector} ${property}: ${actual[property]} / ${expected[property]}`);
        for (const property of ['font', 'color', 'background', 'padding', 'margin']) assert.equal(actual[property], expected[property], `${theme} ${selector} ${property}`);
      }
      } catch (error) { failure = error.message; process.exitCode = 1; }
      results.push({ theme, scheme, scale, comparisons, ...(failure ? { failure } : {}) });
      console.log(JSON.stringify({ theme, scheme, scale, failure: failure || null }));
      await writeFile(new URL('presentation.json', output), JSON.stringify(results, null, 2));
      await shared.close(); await source.close();
    }
  } catch (error) { results.push({ failure: error.stack }); console.error(error); process.exitCode = 1; }
  finally { await writeFile(new URL('presentation.json', output), JSON.stringify(results, null, 2)); await browser.close(); }
}
async function specialEvents() {
  const browser = await launch(), result = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    await page.goto(`${base}/laplace-feed.html?mode=shared&theme=blank&count=65&allEvents&showMedal&currentRoomOnly`, { waitUntil: 'domcontentloaded' });
    await page.locator('.rewards-item-wrap .avatar-wrap').last().waitFor();
    await page.locator('.rewards-item-wrap .avatar-wrap').last().hover();
    await page.getByRole('tooltip').last().waitFor();
    assert(await page.getByRole('tooltip').last().evaluate(e => e.getRootNode() instanceof ShadowRoot && Boolean(e.closest('.laplace-floating-layer'))));
    result.tooltip = true;
    const medals = await page.locator('.event[data-laplace-medal-hidden] .fans-medal').evaluateAll(es => es.map(e => getComputedStyle(e).display));
    assert(medals.length > 0 && medals.every(display => display === 'none'));
    result.medal = true;
    await page.getByLabel('主题', { exact: true }).selectOption('imported');
    await page.locator('.event--message .message').last().waitFor();
    const background = await page.locator('.event--message .message').last().evaluate(e => getComputedStyle(e).backgroundColor);
    assert.notEqual(background, 'rgba(0, 0, 0, 0)'); result.imported = true;
    await page.screenshot({ path: new URL('special-events.png', output).pathname.replace(/^\/(\w:)/, '$1') });
  } catch (error) { result.failure = error.stack; console.error(error); process.exitCode = 1; }
  finally { await writeFile(new URL('special-events.json', output), JSON.stringify(result, null, 2)); await browser.close(); }
}
async function edgeCases() {
  const browser = await launch(), result = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    await page.goto(`${base}/laplace-feed.html?mode=shared&theme=bubble-next&count=50&videoLinks`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.feedValidation?.replace);
    await page.evaluate(() => {
      const make = (id, type, patch = {}) => ({ id, roomId: 545068, msgType: type === 'gift' ? 1 : 0, ts: 1795766400000,
        user: { uid: '10', uname: '发送者', avatar: '/media/noface.gif', guardLevel: 0 }, text: '看看 BV1xx411c7mD',
        laplace: { sourceMode: 'direct', sourceCommand: 'DANMU_MSG', platform: 'bilibili', event: { id, type, origin: 545068, uid: 10, username: '发送者', timestampNormalized: 1795766400000, avatar: '/media/noface.gif', message: '看看 BV1xx411c7mD', ...patch } } });
      const main = make('edge-main', 'message', { reply: { uid: 20, uname: '回复者' } }); main.danmuDeleted = true;
      const emote = make('edge-emote', 'message', { emote: { url: '/media/noface.gif', emoticon_unique: '表情' } }); emote.danmuRepeatCount = 3;
      const gift = make('edge-gift', 'gift', { giftId: 1, giftName: '礼物', giftAmount: 1, coinType: 'gold', price: 30000, priceNormalized: 30, bizSource: 'voice_chat_room', receiver: { uid: 20, uname: '回复者' } });
      gift.gift = { id: 1, name: '礼物', count: 1, total: 30000, price: 30000, coinType: 'gold' };
      window.feedValidation.nicknames({ 10: '发送者昵称', 20: '对象昵称' });
      window.feedValidation.replace([main, emote, gift, make('edge-notice', 'notice'), make('edge-mvp', 'mvp')]);
    });
    await page.waitForTimeout(600);
    const danmu = page.getByRole('region', { name: '弹幕', exact: true });
    assert.equal(await danmu.locator('.event-row-slot').count(), 2); result.omitted = true;
    assert.equal(await danmu.locator('.event-recall-status').count(), 1); result.recalled = true;
    assert.match(await danmu.locator('[data-host-repeat-count]').innerText(), /×3/); result.emoteRepeat = true;
    assert.match(await danmu.locator('a.bilibili-video-link').getAttribute('href'), /BV1xx411c7mD/); result.video = true;
    assert.match(await danmu.locator('.username').first().innerText(), /发送者昵称/);
    assert.match(await danmu.locator('.reply-username').innerText(), /对象昵称/); result.nicknames = true;
    await danmu.locator('.reply-username').click(); assert.match(await page.getByRole('status').innerText(), /（20）/);
    await danmu.locator('.username').first().click(); assert.match(await page.getByRole('status').innerText(), /（10）/);
    await danmu.locator('.reply-username').press('Enter'); assert.match(await page.getByRole('status').innerText(), /（20）/);
    const gift = page.getByRole('region', { name: '礼物', exact: true });
    await gift.locator('.gift-receiver-username').click(); assert.match(await page.getByRole('status').innerText(), /（20）/);
    await gift.locator('.gift-image-wrap').filter({ visible: true }).first().click(); assert.match(await page.getByRole('status').innerText(), /特效：edge-gift/);
    result.actions = true;
    await page.getByRole('button', { name: '追加100条', exact: true }).click();
    await page.locator('.events-list-wrap.reduced-motion').first().waitFor(); result.reducedMotion = true;
    await page.waitForTimeout(1200); assert.equal(await page.locator('.events-list-wrap.reduced-motion').count(), 0);
    await page.screenshot({ path: new URL('edge-cases.png', output).pathname.replace(/^\/(\w:)/, '$1') });
  } catch (error) { result.failure = error.stack; console.error(error); process.exitCode = 1; }
  finally { await writeFile(new URL('edge-cases.json', output), JSON.stringify(result, null, 2)); await browser.close(); }
}
async function scaledReading() {
  const browser = await launch(), result = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    await page.goto(`${base}/laplace-feed.html?mode=shared&theme=simple&count=10000&scale=1.25`, { waitUntil: 'domcontentloaded' });
    await page.locator('.event--message').last().waitFor(); await pause(800);
    await page.getByRole('button', { name: '切换方向', exact: true }).click(); await pause(600);
    const area = page.getByRole('region', { name: '弹幕', exact: true }).locator('.event-area');
    await area.hover(); await page.mouse.wheel(0, 500); await pause(400);
    const anchor = () => area.evaluate(e => {
      const viewport = e.getBoundingClientRect();
      const row = [...e.querySelectorAll('.event-row-slot')].find(row => row.getBoundingClientRect().bottom > viewport.top);
      return { id: row.dataset.eventId, offset: row.getBoundingClientRect().top - viewport.top, scroll: e.scrollTop };
    });
    const before = await anchor();
    assert(before.scroll > 0);
    await page.getByRole('button', { name: '追加100条', exact: true }).click(); await pause(500);
    const appended = await anchor();
    assert.equal(appended.id, before.id); assert(Math.abs(appended.offset - before.offset) < 1); result.appended = { before, after: appended };
    await page.getByRole('checkbox', { name: '弹幕', exact: true }).uncheck();
    await page.getByRole('checkbox', { name: '弹幕', exact: true }).check(); await pause(700);
    const restored = await anchor();
    assert.equal(restored.id, before.id); assert(Math.abs(restored.offset - before.offset) < 1); result.restored = restored;
    await drag(page, '调整左右区域宽度', -180, 0); await pause(500);
    const resized = await anchor();
    assert.equal(resized.id, before.id); assert(Math.abs(resized.offset - before.offset) < 1); result.resized = resized;
    await page.screenshot({ path: new URL('scaled-reading.png', output).pathname.replace(/^\/(\w:)/, '$1') });
    await page.route('**/fontsapi.zeoseven.com/**', route => route.abort());
    await page.getByLabel('主题', { exact: true }).selectOption('orange-block');
    await page.locator('.event--message').last().waitFor();
    assert.equal(await page.getByRole('alert').count(), 0); result.fontFallback = true;
  } catch (error) { result.failure = error.stack; console.error(error); process.exitCode = 1; }
  finally { await writeFile(new URL('scaled-reading.json', output), JSON.stringify(result, null, 2)); await browser.close(); }
}
async function lifecycle() {
  const results = [];
  for (const mode of ['shared', 'iframe']) {
    const browser = await launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
      await page.goto(`${base}/laplace-feed.html?mode=${mode}&theme=bubble-next&count=10000`);
      await page.waitForFunction(() => window.feedValidation?.events() === 10000); await pause(1200);
      const cdp = await page.context().newCDPSession(page);
      const snapshots = [];
      const sample = async phase => {
        await pause(400); await cdp.send('HeapProfiler.collectGarbage');
        snapshots.push({ phase, heap: await cdp.send('Runtime.getHeapUsage'), dom: await cdp.send('Memory.getDOMCounters'), frames: page.frames().length, hosts: await page.locator('[data-laplace-shared-feed]').count(), fonts: await page.locator('head style[data-laplace-fonts]').count() });
      };
      await sample('shown');
      for (let cycle = 1; cycle <= 3; cycle++) {
        for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) await page.getByRole('checkbox', { name, exact: true }).uncheck();
        await sample(`hidden-${cycle}`);
        assert.equal(page.frames().length, 1);
        assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 0);
        assert.equal(await page.locator('head style[data-laplace-fonts]').count(), 0);
        for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) await page.getByRole('checkbox', { name, exact: true }).check();
        await page.getByLabel('主题', { exact: true }).selectOption(cycle % 2 ? 'simple' : 'bubble-next');
        await pause(600); await sample(`restored-${cycle}`);
        assert.equal(page.frames().length, mode === 'iframe' ? 6 : 1);
        assert.equal(await page.locator('[data-laplace-shared-feed]').count(), mode === 'shared' ? 5 : 0);
      }
      results.push({ mode, snapshots }); console.log(JSON.stringify(results.at(-1)));
      await writeFile(new URL('lifecycle.json', output), JSON.stringify(results, null, 2));
    } finally { await browser.close(); }
  }
}
if (process.argv.includes('--benchmark')) await benchmark();
else if (process.argv.includes('--lifecycle')) await lifecycle();
else if (process.argv.includes('--presentation')) await presentation();
else if (process.argv.includes('--special')) await specialEvents();
else if (process.argv.includes('--edge-cases')) await edgeCases();
else if (process.argv.includes('--scaled-reading')) await scaledReading();
else await acceptance();
