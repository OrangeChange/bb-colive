import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const workbenchMode = process.argv.includes('--workbench');
const binary = workbenchMode ? process.env.LAPLACE_WORKBENCH_EXE : process.env.LAPLACE_VALIDATION_EXE || fileURLToPath(new URL('../.superpowers/webview2-laplace/build/release/bb-colive.exe', import.meta.url));
if (workbenchMode) assert(binary, '必须指定隔离工作台程序路径');
const rowVariant = process.env.LAPLACE_ROW_VARIANT;
const resourceVariant = process.env.LAPLACE_RESOURCE_VARIANT;
if (resourceVariant) assert(['baseline', 'candidate'].includes(resourceVariant));
if (rowVariant) assert(['transform', 'top'].includes(rowVariant));
const output = new URL(workbenchMode ? (process.argv.includes('--preview-cost') ? `../docs/local-history/acceptance/laplace-workbench/preview-cost/${process.env.LAPLACE_PREVIEW_VARIANT ? process.env.LAPLACE_PREVIEW_VARIANT + '/' : process.env.LAPLACE_AVATAR_PROBE ? 'avatar-' + process.env.LAPLACE_AVATAR_PROBE + '/' : ''}` : process.env.LAPLACE_RELEASE_FIXED === '1' ? '../docs/local-history/acceptance/laplace-workbench/fixed/' : '../docs/local-history/acceptance/laplace-workbench/') : resourceVariant ? `../docs/local-history/acceptance/laplace-resources/${resourceVariant}/` : rowVariant ? `../docs/local-history/acceptance/laplace-positioning/${rowVariant}/` : '../docs/local-history/acceptance/laplace-webview2/', import.meta.url);
const endpoint = 'http://127.0.0.1:9284';
const base = `http://tauri.localhost/${resourceVariant === 'baseline' ? 'laplace-feed-baseline.html' : rowVariant === 'top' ? 'laplace-feed-top.html' : 'laplace-feed.html'}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
await mkdir(output, { recursive: true });
const save = (name, data) => writeFile(new URL(name, output), JSON.stringify(data, null, 2));

function processMemory(pid) {
  const command = `$all=Get-CimInstance Win32_Process; $privateWs=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object {$privateWs[[int]$_.IDProcess]=[long]$_.WorkingSetPrivate}; $ids=[System.Collections.Generic.HashSet[int]]::new(); [void]$ids.Add(${pid}); do { $added=$false; foreach($p in $all) { if($ids.Contains([int]$p.ParentProcessId) -and $ids.Add([int]$p.ProcessId)) {$added=$true} } } while($added); @($all | Where-Object {$ids.Contains([int]$_.ProcessId)} | ForEach-Object { $p=Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; if($p) { $kind=if($_.ProcessId -eq ${pid}) {'app'} elseif($_.CommandLine -match '--type=([^ ]+)') {$Matches[1]} else {'browser'}; [pscustomobject]@{pid=$p.Id;type=$kind;privateBytes=$p.PrivateMemorySize64;workingSet=$p.WorkingSet64;privateWorkingSet=$privateWs[$p.Id]} } }) | ConvertTo-Json -Compress`;
  return JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8', windowsHide: true }));
}

async function launch() {
  let occupied = false;
  try { occupied = (await fetch(`${endpoint}/json/version`)).ok; } catch {}
  assert(!occupied, '验收调试端口已被占用，须等待当前隔离实例结束');
  const child = spawn(binary, ['--background'], { windowsHide: true, stdio: 'ignore', env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9284' } });
  let browser;
  try {
    for (let i = 0; i < 120; i++) {
      if (child.exitCode !== null) throw Error(`验收程序退出：${child.exitCode}`);
      try { const response = await fetch(`${endpoint}/json/version`); if (response.ok) break; } catch {}
      if (i === 119) throw Error('WebView2 调试端口未就绪');
      await pause(250);
    }
    browser = await chromium.connectOverCDP(endpoint);
    const context = browser.contexts()[0];
    let page = context.pages()[0];
    if (!page) page = await context.waitForEvent('page');
    await page.waitForFunction(() => window.__TAURI_INTERNALS__?.invoke);
    assert.equal(await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:app|identifier')), workbenchMode ? 'orange.bbcolive.laplace-workbench' : 'orange.bbcolive.laplace-acceptance');
    const dataRoot = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('get_app_data_directory'));
    assert.equal(dataRoot.replaceAll('\\', '/'), binary.replaceAll('\\', '/').replace(/\/[^/]+$/, '/data'));
    await page.waitForLoadState('domcontentloaded');
    await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|show', { label: 'main' }));
    const nativeViewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio }));
    await page.setViewportSize({ width: 1400, height: 1000 });
    page.setDefaultTimeout(10000);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    const version = await (await fetch(`${endpoint}/json/version`)).json();
    return { child, browser, page, cdp, version, dataRoot, nativeViewport, close: async () => { await browser.close(); child.kill(); await pause(700); } };
  } catch (error) { if (browser) await browser.close(); child.kill(); throw error; }
}

async function load(page, mode, theme = 'simple', extra = '', entry = base) {
  await page.goto(`${entry}?mode=${mode}&theme=${theme}&count=10000&${extra}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.feedValidation?.events() === 10000);
  if (mode === 'shared') await page.locator('.event--gift').last().waitFor();
  if (mode === 'iframe') await page.waitForFunction(() => document.querySelectorAll('iframe').length === 5);
  await pause(1600);
}

async function sample(instance, phase, collectGarbage = true) {
  if (collectGarbage) await instance.cdp.send('HeapProfiler.collectGarbage');
  const processes = processMemory(instance.child.pid);
  assert(processes.some(p => p.type === 'renderer'), '采样必须包含本实例的 WebView2 渲染进程');
  assert(processes.every(p => Number.isFinite(p.privateWorkingSet)), '私有工作集计数必须覆盖本实例全部进程');
  return { phase, events: await instance.page.evaluate(() => window.laplaceWorkbench?.events() ?? window.feedValidation?.events() ?? 0), heap: await instance.cdp.send('Runtime.getHeapUsage'), dom: await instance.cdp.send('Memory.getDOMCounters'), frames: instance.page.frames().length, hosts: await instance.page.locator('[data-laplace-shared-feed]').count(), fonts: await instance.page.locator('head style[data-laplace-fonts]').count(), processes, privateBytes: processes.reduce((n, p) => n + p.privateBytes, 0), workingSet: processes.reduce((n, p) => n + p.workingSet, 0), privateWorkingSet: processes.reduce((n, p) => n + p.privateWorkingSet, 0) };
}

async function operations() {
  const instance = await launch(), { page } = instance;
  const result = { version: instance.version, dataRoot: instance.dataRoot, nativeViewport: instance.nativeViewport, errors: [] };
  page.on('pageerror', error => result.errors.push(error.message));
  try {
    await load(page, 'shared', 'bubble-next', 'scale=1.25');
    assert.equal(page.frames().length, 1);
    assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 5);
    await page.locator('.event-menu-trigger').last().click();
    await page.getByRole('menuitem', { name: '收藏事件', exact: true }).click();
    assert.match(await page.getByRole('status').innerText(), /已收藏1条/);
    const retained = await page.locator('.event--gift').last().elementHandle();
    await page.getByRole('button', { name: '切换明暗', exact: true }).click(); await pause(500);
    assert(await retained.evaluate(e => e.isConnected));
    const area = page.locator('.event-area').first();
    await area.hover(); await page.mouse.wheel(0, -800); await pause(500);
    await area.locator('.event-menu-trigger').first().focus();
    const beforeKeyboard = await area.evaluate(e => e.scrollTop);
    await page.keyboard.press('ArrowUp'); await pause(300);
    assert((await area.evaluate(e => e.scrollTop)) < beforeKeyboard, '隐藏滚动条后仍应支持键盘滚动');
    const anchor = () => area.locator('.event-row-slot').evaluateAll(rows => {
      const viewport = rows[0].closest('.event-area').getBoundingClientRect();
      const row = rows.find(e => e.getBoundingClientRect().bottom > viewport.top + 2);
      return { id: row.dataset.eventId, offset: row.getBoundingClientRect().top - viewport.top };
    });
    const before = await anchor();
    await page.getByRole('button', { name: '追加100条', exact: true }).click(); await pause(500);
    const after = await anchor();
    assert.equal(after.id, before.id); assert(Math.abs(after.offset - before.offset) < 1);
    await page.getByRole('checkbox', { name: '弹幕', exact: true }).uncheck();
    await page.getByRole('checkbox', { name: '弹幕', exact: true }).check(); await pause(500);
    const restored = await anchor();
    assert.equal(restored.id, before.id); assert(Math.abs(restored.offset - before.offset) < 1);
    const separator = page.getByRole('separator', { name: '调整左右区域宽度', exact: true });
    const bounds = await separator.boundingBox();
    await page.mouse.move(bounds.x + 2, bounds.y + 30); await page.mouse.down();
    await page.mouse.move(bounds.x + 102, bounds.y + 30, { steps: 8 }); await page.mouse.up(); await pause(500);
    const resized = await anchor(); assert.equal(resized.id, before.id); assert(Math.abs(resized.offset - before.offset) < 1);
    const vertical = await page.getByRole('separator', { name: '调整弹幕与互动区域高度', exact: true }).boundingBox();
    const heightBefore = await area.evaluate(e => e.clientHeight);
    await page.mouse.move(vertical.x + 25, vertical.y + 2); await page.mouse.down();
    await page.mouse.move(vertical.x + 25, vertical.y - 68, { steps: 8 }); await page.mouse.up(); await pause(500);
    assert((await area.evaluate(e => e.clientHeight)) < heightBefore - 50);
    const resizedVertical = await anchor(); assert.equal(resizedVertical.id, before.id); assert(Math.abs(resizedVertical.offset - before.offset) < 1);
    result.reading = { before, after, restored, resized, resizedVertical };
    await page.getByRole('button', { name: '切换方向', exact: true }).click(); await pause(500);
    const eventIds = await area.locator('.event-row-slot').evaluateAll(rows => rows.map(e => Number(e.dataset.eventId.match(/event-(\d+)/)?.[1])));
    assert(eventIds.length > 1 && eventIds.every((value, i) => !i || value < eventIds[i - 1]));
    await area.hover(); await page.mouse.wheel(0, -10000000); await pause(500);
    assert((await area.evaluate(e => e.scrollTop)) < 1);
    assert.equal(await area.locator('.event-row-slot').first().getAttribute('data-index'), '0');
    result.operations = { favorite: true, brightnessRetained: true, keyboardScroll: true, resized: true, direction: true };
    await page.screenshot({ path: fileURLToPath(new URL('shared-scaled.png', output)) });
    assert.deepEqual(result.errors, []);
  } catch (error) { result.failure = error.stack; throw error; }
  finally { await save('operations.json', result); await instance.close(); }
}

async function presentation() {
  const instance = await launch(), { page } = instance, results = [];
  const themes = (await readdir(new URL('../public/laplace/templates/', import.meta.url))).filter(n => n.endsWith('.css')).map(n => n.slice(0, -4));
  const cases = themes.flatMap(theme => ['light', 'dark'].map(scheme => ({ theme, scheme, scale: 1 })));
  cases.push(...['simple', 'bubble-next'].map(theme => ({ theme, scheme: 'light', scale: 1.25 })));
  const selectors = ['.event--message', '.event--interaction', '.event--gift', '.event--superchat', '.event--toast'];
  const snapshot = element => { const s = getComputedStyle(element), r = element.getBoundingClientRect(); return { width: r.width, height: r.height, font: s.font, color: s.color, background: s.backgroundColor, padding: s.padding, margin: s.margin }; };
  try {
    for (const item of cases) {
      const comparisons = [];
      try {
        const captured = {};
        for (const mode of ['shared', 'iframe']) {
          await load(page, mode, item.theme, `scheme=${item.scheme}&scale=${item.scale}`);
          await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
          await Promise.all(page.frames().map(frame => frame.evaluate(() => document.fonts.ready.then(() => null))));
          captured[mode] = [];
          for (const [index, selector] of selectors.entries()) {
            const frame = mode === 'shared' ? page : page.frames()[index + 1];
            const value = await frame.locator(selector).last().evaluate(snapshot);
            if (mode === 'iframe') { const el = await frame.frameElement(); const scale = await el.evaluate(e => e.getBoundingClientRect().width / parseFloat(getComputedStyle(e).width)); value.width *= scale; value.height *= scale; }
            captured[mode].push(value);
          }
        }
        for (const [index, selector] of selectors.entries()) {
          const actual = captured.shared[index], expected = captured.iframe[index]; comparisons.push({ selector, actual, expected });
          for (const prop of ['width', 'height']) assert(Math.abs(actual[prop] - expected[prop]) < 1, `${selector} ${prop}: ${actual[prop]} / ${expected[prop]}`);
          for (const prop of ['font', 'color', 'background', 'padding', 'margin']) assert.equal(actual[prop], expected[prop], `${selector} ${prop}`);
        }
        results.push({ ...item, comparisons });
      } catch (error) { results.push({ ...item, comparisons, failure: error.message }); }
      await save('presentation.json', results); console.log(JSON.stringify({ ...item, failure: results.at(-1).failure || null }));
    }
    assert(results.every(r => !r.failure), '存在主题比对差异');
  } finally { await instance.close(); }
}

async function benchmark() {
  const results = [];
  for (const theme of ['simple', 'bubble-next']) for (let round = 1; round <= 3; round++) for (const mode of ['native', 'iframe', 'shared']) {
    const instance = await launch(), { page, cdp } = instance;
    try {
      await load(page, mode, theme);
      await Promise.all(page.frames().map(frame => frame.evaluate(() => document.fonts.ready.then(() => null))));
      await cdp.send('Performance.enable'); await cdp.send('HeapProfiler.collectGarbage');
      const before = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      for (let i = 0; i < 10; i++) { await page.evaluate(() => window.feedValidation.append(100)); await pause(200); }
      await pause(600);
      const after = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      assert.equal(await page.evaluate(() => window.feedValidation.events()), 11000);
      results.push({ theme, round, mode, version: instance.version.Browser, nativeViewport: instance.nativeViewport, ...await sample(instance, 'shown'), taskMs: (after.TaskDuration - before.TaskDuration) * 1000, scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000 });
      await save('benchmark.json', results); console.log(JSON.stringify(results.at(-1)));
    } finally { await instance.close(); }
  }
}

async function lifecycle() {
  const results = [];
  for (const mode of ['native', 'iframe', 'shared']) {
    const instance = await launch(), { page } = instance;
    try {
      await load(page, mode, 'bubble-next'); const snapshots = [await sample(instance, 'shown')];
      for (let cycle = 1; cycle <= 3; cycle++) {
        for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) await page.getByRole('checkbox', { name, exact: true }).uncheck();
        await pause(1500); snapshots.push(await sample(instance, `hidden-${cycle}`));
        assert.equal(page.frames().length, 1); assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 0); assert.equal(await page.locator('head style[data-laplace-fonts]').count(), 0);
        for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) await page.getByRole('checkbox', { name, exact: true }).check();
        await pause(1500); snapshots.push(await sample(instance, `restored-${cycle}`));
        assert.equal(page.frames().length, mode === 'iframe' ? 6 : 1);
      }
      for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) await page.getByRole('checkbox', { name, exact: true }).uncheck();
      await pause(10000); snapshots.push(await sample(instance, 'hidden-10s'));
      await page.goto('about:blank'); await pause(2000); snapshots.push(await sample(instance, 'left-page'));
      results.push({ mode, snapshots }); await save('lifecycle.json', results); console.log(JSON.stringify({ mode, snapshots: snapshots.map(s => ({ phase: s.phase, heap: s.heap.usedSize, privateBytes: s.privateBytes })) }));
    } finally { await instance.close(); }
  }
}

async function geometry() {
  const instance = await launch(), results = [];
  try {
    for (const mode of ['shared', 'iframe']) {
      await load(instance.page, mode, 'blank');
      const frame = mode === 'shared' ? instance.page : instance.page.frames()[1];
      results.push({ mode, geometry: await frame.evaluate(() => {
        const root = document.querySelector('[data-laplace-shared-feed]')?.shadowRoot || document;
        const selectors = ['.event-area', '.event-list', '.event--message', '[data-radix-scroll-area-viewport]'];
        return { dpr: devicePixelRatio, width: innerWidth, elements: selectors.map(selector => {
          const e = root.querySelector(selector); if (!e) return { selector };
          const s = getComputedStyle(e); return { selector, className: e.className, width: e.getBoundingClientRect().width, client: e.clientWidth, offset: e.offsetWidth, scroll: e.scrollWidth, scrollbar: s.scrollbarWidth, overflow: s.overflowY, zoom: s.zoom, padding: s.padding, border: s.borderWidth };
        }) };
      }) });
    }
    console.log(JSON.stringify(results, null, 2)); await save('geometry.json', results);
    const area = results[0].geometry.elements.find(e => e.selector === '.event-area');
    assert(Math.abs(area.width - area.client) < 1, '共享区域不应由滚动条占去卡片宽度');
    const cardWidth = row => row.geometry.elements.find(e => e.selector === '.event--message').width;
    assert(Math.abs(cardWidth(results[0]) - cardWidth(results[1])) < 1, '共享与源卡片宽度应一致');
  } finally { await instance.close(); }
}

async function layers() {
  const results = [];
  for (const theme of ['simple', 'bubble-next']) for (const mode of ['native', 'iframe', 'shared']) {
    const instance = await launch();
    try {
      await load(instance.page, mode, theme);
      let tree = [];
      instance.cdp.on('LayerTree.layerTreeDidChange', value => { tree = value.layers || []; });
      await instance.cdp.send('DOM.enable'); await instance.cdp.send('LayerTree.enable');
      await instance.page.screenshot(); await pause(600);
      const details = [];
      for (const layer of tree) {
        if (!layer.drawsContent) continue;
        const item = { id: layer.layerId, width: layer.width, height: layer.height, paintCount: layer.paintCount };
        try {
          Object.assign(item, await instance.cdp.send('LayerTree.compositingReasons', { layerId: layer.layerId }));
          if (layer.backendNodeId) {
            const { node } = await instance.cdp.send('DOM.describeNode', { backendNodeId: layer.backendNodeId });
            item.node = { name: node.nodeName, attributes: node.attributes };
          }
        } catch (error) { item.error = error.message; }
        details.push(item);
      }
      const reasons = {};
      for (const item of details) for (const reason of item.compositingReasonIds || []) reasons[reason] = (reasons[reason] || 0) + 1;
      results.push({ theme, mode, available: tree.length > 0, total: tree.length, content: details.length, reasons, details });
      await save('layers.json', results); console.log(JSON.stringify({ theme, mode, total: tree.length, content: details.length, reasons }));
      if (!tree.length) return;
    } finally { await instance.close(); }
  }
}

async function retention() {
  const instance = await launch(), { page } = instance;
  const holdResources = process.argv.includes('--hold-theme-resources');
  const coalesced = process.argv.includes('--coalesce-switches');
  const natural = process.argv.includes('--natural-retention');
  const filename = natural ? coalesced ? 'retention-natural-coalesced.json' : 'retention-natural.json' : holdResources ? 'retention-held-resources.json' : coalesced ? 'retention-coalesced.json' : 'retention.json';
  let monitor;
  const visibility = async shown => {
    if (coalesced) await page.evaluate(shown => {
      for (const input of document.querySelectorAll('nav input[type="checkbox"]')) if (input.checked !== shown) input.click();
    }, shown);
    else for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) {
      const input = page.getByRole('checkbox', { name, exact: true });
      if (shown) await input.check(); else await input.uncheck();
    }
  };
  if (holdResources) await page.addInitScript(() => {
    const remove = Element.prototype.remove;
    Element.prototype.remove = function () {
      if (this instanceof HTMLStyleElement && this.hasAttribute('data-laplace-fonts')) return;
      return remove.call(this);
    };
    const append = Element.prototype.append;
    Element.prototype.append = function (...nodes) {
      for (const node of nodes) {
        if (this === document.head && node instanceof HTMLStyleElement && node.hasAttribute('data-laplace-fonts') && [...document.head.querySelectorAll('style[data-laplace-fonts]')].some(current => current.textContent === node.textContent)) continue;
        append.call(this, node);
      }
    };
  });
  const result = { mode: 'shared', variant: rowVariant, holdResources, coalesced, natural, snapshots: [] };
  const record = async phase => {
    const value = { ...await sample(instance, phase, !natural), unixMs: Date.now() }; result.snapshots.push(value); await save(filename, result);
    console.log(JSON.stringify({ phase, heap: value.heap.usedSize, privateBytes: value.privateBytes, gpu: value.processes.filter(p => p.type === 'gpu-process').reduce((n, p) => n + p.privateBytes, 0) }));
  };
  try {
    await load(page, 'shared', 'bubble-next');
    if (natural) {
      const memoryPath = fileURLToPath(new URL(filename.replace('.json', '.jsonl'), output));
      await writeFile(memoryPath, '');
      monitor = spawn('powershell.exe', ['-NoProfile', '-File', fileURLToPath(new URL('./sample-laplace-memory.ps1', import.meta.url)), '-OwnerPid', String(instance.child.pid), '-OutputPath', memoryPath], { windowsHide: true, stdio: 'ignore' });
    }
    await record('shown');
    for (let cycle = 1; cycle <= 12; cycle++) {
      await visibility(false);
      await pause(1500); await record(`hidden-${cycle}`);
      assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 0);
      assert.equal(await page.locator('head style[data-laplace-fonts]').count(), holdResources ? 1 : 0);
      assert.equal(page.frames().length, 1);
      await visibility(true);
      await pause(1500); await record(`restored-${cycle}`);
    }
    await pause(10000); await record('visible-idle-10s');
    await visibility(false);
    await pause(2000); await record('hidden-2s');
    await pause(8000); await record('hidden-10s');
    await pause(20000); await record('hidden-30s');
    await page.goto('about:blank'); await pause(2000); await record('left-page');
    try {
      await instance.cdp.send('Memory.simulatePressureNotification', { level: 'critical' });
      await pause(2000); await record('diagnostic-pressure');
    } catch (error) { result.pressureError = error.message; await save(filename, result); }
  } finally {
    await instance.close();
    if (monitor && monitor.exitCode === null) await new Promise(resolve => monitor.once('exit', resolve));
    if (monitor) assert.equal(monitor.exitCode, 0, '连续内存采样必须完成');
  }
}

async function positioning() {
  const instance = await launch(), { page, cdp } = instance;
  const result = {};
  try {
    await load(page, 'shared', 'bubble-next');
    let tree = [];
    await cdp.send('DOM.enable'); cdp.on('LayerTree.layerTreeDidChange', value => { tree = value.layers || []; });
    await cdp.send('LayerTree.enable'); await page.screenshot(); await pause(600);
    const geometry = () => page.locator('.event-row-slot').evaluateAll(rows => rows.map(row => {
      const r = row.getBoundingClientRect(); return { id: row.dataset.eventId, top: r.top, left: r.left, width: r.width, height: r.height };
    }));
    result.before = { layers: tree.length, geometry: await geometry(), ...await sample(instance, 'transform') };
    await page.locator('.event-row-slot').evaluateAll(rows => rows.forEach(row => {
      const offset = row.style.transform.match(/^translateY\((.+)\)$/)?.[1];
      if (offset) { row.style.top = offset; row.style.transform = 'none'; }
    }));
    await page.screenshot(); await pause(600);
    result.after = { layers: tree.length, geometry: await geometry(), ...await sample(instance, 'top') };
    assert.equal(result.after.geometry.length, result.before.geometry.length);
    result.maxGeometryDelta = 0;
    for (const [index, row] of result.after.geometry.entries()) {
      const before = result.before.geometry[index]; assert.equal(row.id, before.id);
      for (const prop of ['top', 'left', 'width', 'height']) result.maxGeometryDelta = Math.max(result.maxGeometryDelta, Math.abs(row[prop] - before[prop]));
    }
    assert(result.maxGeometryDelta < 1);
    await page.screenshot({ path: fileURLToPath(new URL('positioning-top.png', output)) });
    console.log(JSON.stringify({ before: result.before.layers, after: result.after.layers, maxGeometryDelta: result.maxGeometryDelta }));
    await save('positioning.json', result);
  } finally { await instance.close(); }
}

async function rowMemory() {
  const results = [];
  const pair = resourceVariant ? ['baseline', 'candidate'] : ['transform', 'top'];
  for (const theme of ['simple', 'bubble-next']) for (let round = 1; round <= 3; round++) for (const variant of round % 2 ? pair : [...pair].reverse()) {
    const instance = await launch(), { page, cdp } = instance;
    try {
      const entry = `http://tauri.localhost/laplace-feed${variant === 'baseline' ? '-baseline' : variant === 'top' ? '-top' : ''}.html`;
      await load(page, 'shared', theme, '', entry);
      await page.evaluate(() => document.fonts.ready.then(() => null)); await pause(600);
      const initial = await sample(instance, 'initial');
      await cdp.send('Performance.enable');
      const before = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      for (let i = 0; i < 10; i++) { await page.evaluate(() => window.feedValidation.append(100)); await pause(200); }
      await pause(600);
      const after = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      const appended = await sample(instance, 'appended'); assert.equal(appended.events, 11000);
      let layers = [];
      await cdp.send('DOM.enable'); cdp.on('LayerTree.layerTreeDidChange', value => { layers = value.layers || []; });
      await cdp.send('LayerTree.enable'); await page.screenshot(); await pause(300);
      const reasons = {};
      for (const layer of layers.filter(l => l.drawsContent)) for (const reason of (await cdp.send('LayerTree.compositingReasons', { layerId: layer.layerId })).compositingReasonIds) reasons[reason] = (reasons[reason] || 0) + 1;
      results.push({ theme, round, variant, version: instance.version.Browser, initial, appended, layers: layers.length, reasons, taskMs: (after.TaskDuration - before.TaskDuration) * 1000, scriptMs: (after.ScriptDuration - before.ScriptDuration) * 1000, layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000 });
      await writeFile(new URL(resourceVariant ? '../docs/local-history/acceptance/laplace-resources/comparison.json' : '../docs/local-history/acceptance/laplace-positioning/comparison.json', import.meta.url), JSON.stringify(results, null, 2));
      console.log(JSON.stringify({ theme, round, variant, privateBytes: appended.privateBytes, privateWorkingSet: appended.privateWorkingSet, layers: layers.length }));
    } finally { await instance.close(); }
  }
}

async function rowPresentation() {
  const instance = await launch(), { page } = instance;
  const results = process.argv.includes('--resume') ? JSON.parse(await readFile(new URL('row-presentation.json', output), 'utf8')) : [];
  const themes = (await readdir(new URL('../public/laplace/templates/', import.meta.url))).filter(n => n.endsWith('.css')).map(n => n.slice(0, -4));
  const cases = themes.flatMap(theme => ['light', 'dark'].map(scheme => ({ theme, scheme, scale: 1 })));
  cases.push(...['simple', 'bubble-next'].map(theme => ({ theme, scheme: 'light', scale: 1.25 })));
  const selectors = ['.event--message', '.event--interaction', '.event--gift', '.event--superchat', '.event--toast'];
  try {
    for (const item of cases.slice(results.length)) {
      const captured = {};
      for (const variant of ['transform', 'top']) {
        const entry = `http://tauri.localhost/laplace-feed${variant === 'top' ? '-top' : ''}.html`;
        await load(page, 'shared', item.theme, `scheme=${item.scheme}&scale=${item.scale}`, entry);
        await page.evaluate(() => document.fonts.ready.then(() => null)); await pause(500);
        await page.evaluate(() => {
          for (const host of document.querySelectorAll('[data-laplace-shared-feed]')) for (const animation of host.shadowRoot.getAnimations()) {
            animation.pause(); animation.currentTime = 2000;
          }
        });
        const position = await page.locator('.event-row-slot').first().evaluate(e => ({ top: e.style.top, transform: e.style.transform }));
        assert.equal(position.transform.startsWith('translateY('), variant === 'transform');
        captured[variant] = [];
        for (const selector of selectors) captured[variant].push(await page.locator(selector).last().evaluate(e => {
          const s = getComputedStyle(e), r = e.getBoundingClientRect();
          return { id: e.closest('[data-event-id]').dataset.eventId, text: e.textContent, width: r.width, height: r.height, font: s.font, color: s.color, background: s.backgroundColor, padding: s.padding, margin: s.margin, filter: s.filter, shadow: s.boxShadow };
        }));
        if (['simple', 'bubble-next', 'shed'].includes(item.theme)) await page.screenshot({ path: fileURLToPath(new URL(`rows-${variant}-${item.theme}-${item.scheme}-${item.scale}.png`, output)) });
      }
      for (const [index, actual] of captured.top.entries()) {
        const expected = captured.transform[index];
        for (const prop of ['width', 'height']) assert(Math.abs(actual[prop] - expected[prop]) < 1, `${item.theme} ${selectors[index]} ${prop}`);
        for (const prop of ['id', 'text', 'font', 'color', 'background', 'padding', 'margin', 'filter', 'shadow']) assert.equal(actual[prop], expected[prop], `${item.theme} ${selectors[index]} ${prop}`);
      }
      results.push({ ...item, captured }); await save('row-presentation.json', results); console.log(JSON.stringify({ ...item, passed: true }));
    }
  } finally { await instance.close(); }
}

async function rowScrolling() {
  const results = [];
  for (const theme of ['simple', 'bubble-next']) for (const variant of ['transform', 'top']) {
    const instance = await launch(), { page, cdp } = instance;
    try {
      const entry = `http://tauri.localhost/laplace-feed${variant === 'top' ? '-top' : ''}.html`;
      await load(page, 'shared', theme, 'scale=1.25', entry);
      await page.evaluate(() => document.fonts.ready.then(() => null));
      const area = page.locator('.event-area').first(); await area.hover();
      const visibleRows = [];
      await cdp.send('Performance.enable');
      const before = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      for (const direction of [-1, 1]) for (let n = 0; n < 8; n++) {
        await page.mouse.wheel(0, direction * 1200); await pause(80);
        const visible = await area.evaluate(e => { const viewport = e.getBoundingClientRect(); return [...e.querySelectorAll('.event-row-slot')].filter(row => { const r = row.getBoundingClientRect(); return r.bottom > viewport.top && r.top < viewport.bottom; }).length; });
        assert(visible > 0, '快速滚动后视口必须有已挂载事件'); visibleRows.push(visible);
      }
      const after = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      await page.getByRole('button', { name: '切换方向', exact: true }).click(); await pause(500);
      await area.hover(); await page.mouse.wheel(0, -10000000); await pause(500);
      assert((await area.evaluate(e => e.scrollTop)) < 1);
      assert.equal(await area.locator('.event-row-slot').first().getAttribute('data-index'), '0');
      results.push({ theme, variant, visibleRows, layoutMs: (after.LayoutDuration - before.LayoutDuration) * 1000, taskMs: (after.TaskDuration - before.TaskDuration) * 1000 });
      await save('row-scrolling.json', results); console.log(JSON.stringify(results.at(-1)));
    } finally { await instance.close(); }
  }
}

async function sheetLifetime() {
  const instance = await launch(), { page } = instance;
  const result = {};
  try {
    await page.addInitScript(() => {
      window.sheetCompilations = 0; window.sheetIdentity = new WeakMap(); window.nextSheetIdentity = 0;
      const replace = CSSStyleSheet.prototype.replaceSync;
      CSSStyleSheet.prototype.replaceSync = function (css) { window.sheetCompilations++; return replace.call(this, css); };
    });
    await load(page, 'shared', 'bubble-next');
    const identities = () => page.locator('[data-laplace-shared-feed]').first().evaluate(host => host.shadowRoot.adoptedStyleSheets.map(sheet => {
      if (!window.sheetIdentity.has(sheet)) window.sheetIdentity.set(sheet, ++window.nextSheetIdentity);
      return window.sheetIdentity.get(sheet);
    }));
    const first = await identities(), count = await page.evaluate(() => window.sheetCompilations);
    result.initial = { first, count };
    for (let cycle = 1; cycle <= 2; cycle++) {
      for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) await page.getByRole('checkbox', { name, exact: true }).uncheck();
      assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 0);
      assert.equal(await page.locator('head style[data-laplace-fonts]').count(), 0);
      await pause(1500); await instance.cdp.send('HeapProfiler.collectGarbage');
      const hiddenDom = await instance.cdp.send('Memory.getDOMCounters');
      assert.equal(hiddenDom.nodes, 169, '样式表缓存不应保留已卸载分区的 DOM');
      for (const name of ['弹幕', '互动', '礼物', 'SC', '大航海']) await page.getByRole('checkbox', { name, exact: true }).check();
      await pause(500);
      const restored = { identities: await identities(), count: await page.evaluate(() => window.sheetCompilations) };
      result[`restored-${cycle}`] = restored;
      assert.equal(restored.count, count, '当前主题恢复分区不应重复解析构造样式表');
      assert.deepEqual(restored.identities, first);
    }
    await page.getByLabel('主题', { exact: true }).selectOption('simple'); await pause(600);
    const simple = await identities();
    await page.getByLabel('主题', { exact: true }).selectOption('bubble-next'); await pause(600);
    const returned = await identities(); assert.notEqual(returned[1], first[1], '离开的主题应释放其样式表缓存');
    result.themeSwitch = { simple, returned, count: await page.evaluate(() => window.sheetCompilations) };
    await page.goto('about:blank'); await instance.cdp.send('HeapProfiler.collectGarbage');
    result.left = await instance.cdp.send('Memory.getDOMCounters'); assert.equal(result.left.nodes, 4);
  } catch (error) { result.failure = error.message; throw error; }
  finally { await save('sheet-lifetime.json', result); await instance.close(); }
}

async function workbench() {
  const instance = await launch(), { page } = instance;
  const result = { errors: [], version: instance.version.Browser, binary, dataRoot: instance.dataRoot };
  page.on('pageerror', error => result.errors.push(error.message));
  try {
    await page.waitForFunction(() => window.laplaceWorkbench && window.laplaceWorkbench.phase() !== 'restoring', { timeout: 30000 });
    await page.evaluate(() => window.laplaceWorkbench.prepare(10000));
    await page.getByRole('radio', { name: '布局：多区', exact: true }).click();
    await page.locator('[data-laplace-shared-feed]').first().waitFor(); await pause(1800);
    result.hosts = await page.locator('[data-laplace-shared-feed]').count();
    result.frames = page.frames().length;
    result.events = await page.evaluate(() => window.laplaceWorkbench.events());
    const area = page.locator('.event-area').first();
    await area.hover(); await page.mouse.wheel(0, -1200); await pause(500);
    const anchor = () => area.locator('.event-row-slot').evaluateAll(rows => {
      const viewport = rows[0].closest('.event-area').getBoundingClientRect();
      const row = rows.find(e => e.getBoundingClientRect().bottom > viewport.top + 2);
      return { id: row.dataset.eventId, offset: row.getBoundingClientRect().top - viewport.top };
    });
    const before = await anchor();
    await page.evaluate(() => window.laplaceWorkbench.append(100)); await pause(500);
    const after = await anchor(); assert.equal(after.id, before.id); assert(Math.abs(after.offset - before.offset) < 1);
    await page.getByRole('button', { name: '互动', exact: true }).click(); await area.hover(); await pause(400);
    assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 4);
    await page.getByRole('button', { name: '互动', exact: true }).click(); await area.hover(); await pause(400);
    assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 5);
    for (const [name, dx, dy] of [['调整左右区域宽度', 80, 0], ['调整弹幕与互动区域高度', 0, -60]]) {
      const box = await page.getByRole('separator', { name, exact: true }).boundingBox();
      await page.mouse.move(box.x + 2, box.y + 2); await page.mouse.down();
      await page.mouse.move(box.x + 2 + dx, box.y + 2 + dy, { steps: 8 }); await page.mouse.up(); await pause(500);
      const current = await anchor(); assert.equal(current.id, before.id); assert(Math.abs(current.offset - before.offset) < 1);
    }
    result.reading = { before, after, resized: await anchor() };
    await page.evaluate(() => window.laplaceWorkbench.reference(true)); await pause(1800);
    result.referenceFrames = page.frames().length; assert.equal(result.referenceFrames, 6);
    await page.screenshot({ path: fileURLToPath(new URL('workbench-reference.png', output)) });
    await page.evaluate(() => window.laplaceWorkbench.reference(false)); await pause(1800);
    assert.equal(page.frames().length, 1); assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 5);
    await page.evaluate(() => window.laplaceWorkbench.applyTheme('simple')); await pause(1000);
    assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 5);
    await page.evaluate(() => window.laplaceWorkbench.applyTheme('bubble-next')); await pause(1000);
    await page.getByRole('button', { name: '样式', exact: true }).click(); await pause(1200);
    result.stylePageFrames = page.frames().length;
    await page.getByTitle('现场（当前页）', { exact: true }).click(); await pause(1500);
    result.returnedFrames = page.frames().length;
    assert.equal(result.returnedFrames, 1); assert.equal(await page.locator('[data-laplace-shared-feed]').count(), 5);
    result.controls = await page.locator('button,input,[role="separator"]').evaluateAll(elements => [...new Set(elements.map(e => JSON.stringify({ role: e.getAttribute('role'), label: e.getAttribute('aria-label'), title: e.getAttribute('title'), text: e.innerText?.slice(0, 60), type: e.getAttribute('type') })))].slice(0, 120).map(JSON.parse));
    await page.screenshot({ path: fileURLToPath(new URL('workbench-verified.png', output)) });
    result.memory = await sample(instance, 'full-workbench');
    assert.equal(result.hosts, 5); assert.equal(result.frames, 1); assert.equal(result.events, 10000);
    console.log(JSON.stringify({ hosts: result.hosts, frames: result.frames, errors: result.errors }));
  } catch (error) { result.failure = error.stack; throw error; }
  finally { await save('workbench.json', result); await instance.close(); }
}

async function workbenchMemory() {
  const instance = await launch(), { page, cdp } = instance;
  if (process.env.LAPLACE_AVATAR_PROBE) {
    const avatars = JSON.parse(await readFile(new URL('../.superpowers/preview-avatar-probe/manifest.json', import.meta.url), 'utf8'));
    await page.context().route('http://tauri.localhost/media/**', async route => {
      const path = avatars[new URL(route.request().url()).pathname];
      if (path && process.env.LAPLACE_AVATAR_PROBE === 'resized') await route.fulfill({ path, contentType: 'image/png' });
      else await route.continue();
    });
  }
  if (process.env.LAPLACE_RESOURCE_PROBE) await page.context().route('http://tauri.localhost/**', async route => {
    const type = route.request().resourceType();
    if (process.env.LAPLACE_RESOURCE_PROBE === 'images' && type === 'image') {
      await route.fulfill({contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLPsAAAAASUVORK5CYII=', 'base64')});
    } else if (process.env.LAPLACE_RESOURCE_PROBE === 'fonts' && type === 'font') await route.abort();
    else await route.continue();
  });
  if (process.env.LAPLACE_SYSTEM_FONT_PROBE === '1') {
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        if (!document.head || document.getElementById('system-font-probe')) return;
        const style = document.createElement('style'); style.id = 'system-font-probe';
        style.textContent = '*{font-family:Arial,sans-serif!important}'; document.head.append(style);
      }); observer.observe(document, {childList:true, subtree:true});
    });
    await page.reload({waitUntil:'domcontentloaded'});
  }
  const result = { mode: process.env.LAPLACE_PROFILE_MODE || 'shared', phases: [], errors: [], http: [] };
  const editorProfile = process.env.LAPLACE_PROFILE_EDITOR === '1';
  const resultName = `memory-${result.mode}${editorProfile ? '-editor' : ''}.json`;
  result.fontRequests = [];
  page.on('request', request => { if (request.resourceType() === 'font') result.fontRequests.push({url:request.url(),at:Date.now()}); });
  let modelsLoaded = false;
  let phase = 'startup';
  page.on('pageerror', error => result.errors.push({ phase, message: error.message, stack: error.stack }));
  page.on('response', async response => {
    if (!response.url().startsWith('http://ipc.localhost/')) return;
    const command = decodeURIComponent(new URL(response.url()).pathname);
    if (['/plugin:http|fetch', '/plugin:http|fetch_send', '/plugin:http|fetch_cancel_body'].includes(command)) {
      const payload = JSON.parse(response.request().postData() || '{}');
      result.http.push({ phase, command, rid: payload.rid, url: payload.clientConfig?.url, result: await response.text(), at: Date.now() });
    }
    if ((await response.allHeaders())['tauri-response'] === 'error') result.errors.push({ phase, command: decodeURIComponent(new URL(response.url()).pathname), payload: response.request().postData(), error: await response.text() });
  });
  const dumps = [];
  const tracing = process.env.LAPLACE_MEMORY_TRACE === '1';
  cdp.on('Tracing.dataCollected', ({ value }) => dumps.push(...value.filter(event => event.ph === 'v')));
  try {
    if (tracing) await cdp.send('Tracing.start', { categories: 'disabled-by-default-memory-infra', options: 'record-until-full', transferMode: 'ReportEvents' });
    if (process.env.LAPLACE_NATIVE_SAMPLE === '1') await cdp.send('Memory.startSampling', { samplingInterval: 65536, suppressRandomness: true });
    await page.evaluate(() => {
      window.invokeFailures = []; const callbacks = window.__TAURI_INTERNALS__.callbacks, original = callbacks.set;
      window.abortCalls = []; const abort = AbortController.prototype.abort;
      AbortController.prototype.abort = function(reason) { window.abortCalls.push({ stack: new Error().stack, at: Date.now() }); return abort.call(this, reason); };
      callbacks.set = function(id, callback) {
        const stack = new Error().stack;
        return original.call(this, id, value => {
          if (typeof value === 'string' && value.includes('resource id')) window.invokeFailures.push({ error: value, stack, at: Date.now() });
          return callback(value);
        });
      };
    });
    await page.waitForFunction(() => window.laplaceWorkbench && window.laplaceWorkbench.phase() !== 'restoring');
    await page.evaluate(mode => window.laplaceWorkbench.prepare(0, mode), result.mode);
    const collapsePanel = page.getByRole('button', { name: '收起功能面板', exact: true });
    if (await collapsePanel.isVisible()) { await collapsePanel.click(); await pause(800); }
    await page.evaluate(mode => window.laplaceWorkbench.prepare(10000, mode), result.mode);
    await page.getByRole('radio', { name: '布局：多区', exact: true }).click(); await pause(1500);
    assert.equal(await page.locator('[data-laplace-shared-feed]').count(), result.mode === 'native' ? 0 : 5);
    if (result.mode === 'iframe') { await page.evaluate(() => window.laplaceWorkbench.reference(true)); await pause(1500); }
    const checkpoint = async name => {
      phase = name; await pause(1500);
      if (process.env.LAPLACE_MEMORY_COMPACT === '1' && !['editor-advanced', 'returned-idle', 'low-memory', 'normal-restored', 'normal-active'].includes(name)) return;
      const data = await sample(instance, name);
      data.monacoEditors = await page.locator('.monaco-editor').count();
      data.layout = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, panelWidth: document.querySelector('.right-workbench')?.getBoundingClientRect().width, panelExpanded: document.querySelector('[aria-controls="right-workbench-content"]')?.getAttribute('aria-expanded'), rows: [...document.querySelectorAll('.event-area')].map(area => area.querySelectorAll('.event-row-slot').length) }));
      if (modelsLoaded) data.models = await page.evaluate(() => window.laplaceWorkbench?.editorModels());
      data.loadedFonts = await Promise.all(page.frames().map(frame => frame.evaluate(() => [...document.fonts].filter(font => font.status === 'loaded').map(font => ({family:font.family,weight:font.weight})))));
      if (process.env.LAPLACE_FONT_VISUAL === '1' && name === 'editor-advanced') await page.screenshot({path: fileURLToPath(new URL('editor-advanced.png',output))});
      data.iframes = await page.locator('iframe').evaluateAll(frames => frames.map(frame => ({ title: frame.title, source: frame.getAttribute('src') })));
      if (process.argv.includes('--preview-cost')) {
        data.previewInventory = await Promise.all(page.frames().map(frame => frame.evaluate(() => {
          const images = new Map();
          for (const image of document.images) if (image.currentSrc && image.naturalWidth) images.set(image.currentSrc, { url: image.currentSrc, width: image.naturalWidth, height: image.naturalHeight });
          const styles = [...document.styleSheets].map(sheet => { let rules = null; try { rules = sheet.cssRules.length; } catch {} return { href: sheet.href, rules, textLength: sheet.ownerNode?.textContent?.length || 0, copyLength: sheet.ownerNode?.getAttribute('data-preview-source-html')?.length || 0, name: sheet.ownerNode?.getAttribute('data-name') }; });
          const cards = [...document.querySelectorAll('article.theme-library-card')].filter(card => { const rect = card.getBoundingClientRect(); return rect.bottom > 0 && rect.top < innerHeight && rect.width > 0; }).map(card => card.querySelector('strong')?.textContent);
          return { url: location.href, title: document.title, styles, uniqueImages: [...images.values()].sort((a, b) => b.width * b.height - a.width * a.height).slice(0, 15), imagePixels: [...images.values()].reduce((sum, image) => sum + image.width * image.height, 0), events: document.querySelectorAll('.event').length, elements: document.querySelectorAll('*').length, animations: document.getAnimations().length, visibleCards: cards };
        })));
      }
      if (tracing) data.memoryDump = await cdp.send('Tracing.requestMemoryDump', { deterministic: true, levelOfDetail: 'detailed' });
      data.resources = await page.evaluate(() => ({ entries: performance.getEntriesByType('resource').map(e => ({ name: e.name, decodedBodySize: e.decodedBodySize })), invokes: window.invokeFailures, abortCalls: window.abortCalls }));
      result.phases.push(data); await save(resultName, result);
      console.log(JSON.stringify({ mode: result.mode, phase, heap: data.heap.usedSize, dom: data.dom, privateWorkingSet: data.privateWorkingSet, privateBytes: data.privateBytes }));
    };
    await checkpoint('live-before');
    for (let cycle = 1; cycle <= (editorProfile ? 1 : 3); cycle++) {
      phase = `open-${cycle}`; await page.getByRole('button', { name: '样式', exact: true }).click();
      await checkpoint(phase);
      if (editorProfile) {
        const title = result.mode === 'native' ? '原生默认' : '隔离验收 · bubble-next';
        await page.locator('article.theme-library-card').filter({ has: page.getByText(title, { exact: true }) }).getByRole('button', { name: '编辑', exact: true }).click();
        await page.locator('#theme-editor-tab-advanced').waitFor(); await checkpoint('editor-basic');
        await page.locator('#theme-editor-tab-advanced').click(); await page.locator('.monaco-editor').waitFor(); modelsLoaded = true;
        await checkpoint('editor-advanced');
      }
      phase = `return-${cycle}`; await page.getByTitle('现场（当前页）', { exact: true }).click();
      await checkpoint(phase);
      if (editorProfile && process.env.LAPLACE_ASSERT_RELEASE === '1') {
        assert.equal(await page.locator('.monaco-editor').count(), 0, '离开样式页应释放编辑器实例');
        assert.equal((await page.evaluate(() => window.laplaceWorkbench.editorModels())).length, 0, '离开样式页应释放活动文本模型');
      }
    }
    if (editorProfile) {
      await page.getByRole('button', { name: '样式', exact: true }).click(); await pause(500);
      await page.locator('.theme-editor-back').click(); await pause(500);
      if (process.argv.includes('--preview-cost')) await checkpoint('library-return');
      await page.getByTitle('现场（当前页）', { exact: true }).click();
      await checkpoint('editor-closed');
    }
    await pause(15000); await checkpoint('returned-idle');
    if (process.env.LAPLACE_NATIVE_SAMPLE === '1') {
      await save('native-sampling.json', await cdp.send('Memory.getSamplingProfile'));
      await cdp.send('Memory.stopSampling');
    }
    if (process.env.LAPLACE_PLATFORM_MEMORY === '1') {
      try {
        await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('diagnostic_webview_memory', { low: true }));
        await pause(3000); await checkpoint('low-memory');
      } finally { await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('diagnostic_webview_memory', { low: false })); }
      await pause(3000); await checkpoint('normal-restored');
      const area = page.locator('.event-area').first(); await area.hover();
      for (let cycle = 0; cycle < 5; cycle++) { await page.mouse.wheel(0, cycle % 2 ? 1000 : -1000); await page.evaluate(() => window.laplaceWorkbench.append(100)); await pause(250); }
      await checkpoint('normal-active');
    }
    if (process.env.LAPLACE_FINAL_DUMP === '1') {
      await cdp.send('Tracing.start', { traceConfig: { recordMode: 'recordUntilFull', includedCategories: ['disabled-by-default-memory-infra'], memoryDumpConfig: { triggers: [] } }, transferMode: 'ReportEvents' });
      result.finalDump = await cdp.send('Tracing.requestMemoryDump', { deterministic: true, levelOfDetail: 'detailed' });
      const complete = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end'); await complete;
      await save('final-memory-dump.json', dumps);
    }
    if (process.env.LAPLACE_ASSERT_RELEASE === '1') assert(!result.errors.some(error => /resource id.*invalid/.test(error.message || error.error || '')), '完成的请求不应重复关闭资源');
    if (process.env.LAPLACE_MEMORY_COMPACT === '1') return;
    await cdp.send('Memory.simulatePressureNotification', { level: 'critical' }); await checkpoint('memory-pressure');
    if (process.env.LAPLACE_HEAP_SNAPSHOT === '1') {
      const chunks = []; const collect = ({ chunk }) => chunks.push(chunk);
      cdp.on('HeapProfiler.addHeapSnapshotChunk', collect);
      await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
      cdp.off('HeapProfiler.addHeapSnapshotChunk', collect);
      await writeFile(new URL(`heap-${result.mode}-editor.heapsnapshot`, output), chunks.join(''));
    }
    await page.goto('about:blank'); await checkpoint('document-destroyed');
  } catch (error) { result.failure = error.stack; throw error; }
  finally {
    if (tracing) {
      const finished = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end'); await finished;
      await save(`memory-dumps-${result.mode}.json`, dumps);
    }
    await save(resultName, result); await instance.close();
  }
}

async function workbenchRecovery() {
  const instance = await launch(), { page } = instance;
  const mode = process.env.LAPLACE_PROFILE_MODE || 'shared';
  const result = { mode, errors: [] };
  const probe = `release-check-${Date.now()}`;
  page.on('pageerror', error => result.errors.push(error.message));
  try {
    await page.waitForFunction(() => window.laplaceWorkbench && window.laplaceWorkbench.phase() !== 'restoring');
    await page.evaluate(mode => window.laplaceWorkbench.prepare(0, mode), mode);
    await page.evaluate(mode => window.laplaceWorkbench.prepare(10000, mode), mode);
    await page.getByRole('radio', { name: '布局：多区', exact: true }).click(); await pause(1500);
    const area = page.locator('.event-area').first();
    await area.hover(); await page.mouse.wheel(0, -1200); await pause(500);
    const anchor = () => area.locator('.event-row-slot').evaluateAll(rows => {
      const viewport = rows[0].closest('.event-area').getBoundingClientRect();
      const row = rows.find(e => e.getBoundingClientRect().bottom > viewport.top + 2);
      return { id: row.dataset.eventId, offset: row.getBoundingClientRect().top - viewport.top };
    });
    result.before = await anchor();
    const openEditor = async () => {
      await page.getByRole('button', { name: '样式', exact: true }).click(); await pause(500);
      const title = mode === 'native' ? '原生默认' : '隔离验收 · bubble-next';
      await page.locator('article.theme-library-card').filter({ has: page.getByText(title, { exact: true }) }).getByRole('button', { name: '编辑', exact: true }).click();
      await page.locator('#theme-editor-tab-advanced').click();
      await page.locator('.monaco-editor').waitFor();
      await page.locator('.native-css-code-state').waitFor({ state: 'detached' });
    };
    const code = () => page.locator('.monaco-editor .view-lines').innerText();
    const focus = () => page.locator('.monaco-editor .view-lines').click();
    await openEditor(); await focus(); await page.keyboard.press('Control+a');
    await page.keyboard.insertText(`.event{outline:2px solid rgb(12,34,56)!important}/*${probe}*/`);
    await pause(800); assert((await code()).includes(probe));
    let preview;
    for (let attempt = 0; attempt < 30 && !preview; attempt++) {
      for (const frame of page.frames().slice(1)) {
        const event = frame.locator('.event').first();
        if (await event.count() && await event.evaluate(e => getComputedStyle(e).outlineColor) === 'rgb(12, 34, 56)') preview = frame;
      }
      if (!preview) await pause(200);
    }
    if (!preview) {
      result.code = await code();
      result.previewFrames = await Promise.all(page.frames().map(frame => frame.evaluate(() => ({ url: location.href, events: document.querySelectorAll('.event').length, colors: [...document.querySelectorAll('.event')].slice(0, 3).map(event => ({ class: event.className, outline: getComputedStyle(event).outlineColor })), probeStyles: [...document.querySelectorAll('style')].filter(style => style.textContent.includes('release-check')).map(style => style.textContent.slice(-500)) }))));
      await page.screenshot({ path: fileURLToPath(new URL(`recovery-${mode}-preview.png`, output)) });
    }
    assert(preview, '未保存 CSS 应正确渲染到预览'); result.previewApplied = true;
    await page.getByTitle('现场（当前页）', { exact: true }).click(); await pause(1200);
    assert.equal(await page.locator('.monaco-editor').count(), 0);
    assert.equal((await page.evaluate(() => window.laplaceWorkbench.editorModels())).length, 0);
    await page.evaluate(() => window.laplaceWorkbench.append(100)); await pause(500);
    result.returned = await anchor(); assert.equal(result.returned.id, result.before.id); assert(Math.abs(result.returned.offset - result.before.offset) < 1);
    await page.getByRole('button', { name: '样式', exact: true }).click(); await page.locator('.monaco-editor').waitFor();
    assert((await code()).includes(probe)); await focus(); await page.keyboard.press('Control+z'); await pause(300);
    assert(!(await code()).includes(probe), '隐藏恢复后仍能撤销');
    await page.keyboard.press('Control+y'); await pause(300); assert((await code()).includes(probe));
    await page.locator('.theme-editor-back').click(); await pause(500);
    assert.equal((await page.evaluate(() => window.laplaceWorkbench.editorModels())).length, 0);
    const title = mode === 'native' ? '原生默认' : '隔离验收 · bubble-next';
    await page.locator('article.theme-library-card').filter({ has: page.getByText(title, { exact: true }) }).getByRole('button', { name: '编辑', exact: true }).click();
    await page.locator('#theme-editor-tab-advanced').click(); await page.locator('.monaco-editor').waitFor();
    assert((await code()).includes(probe)); await focus(); await page.keyboard.press('Control+z'); await pause(300);
    assert(!(await code()).includes(probe), '重新打开后仍能撤销');
    result.draftUndoRedo = true;
    await page.getByTitle('现场（当前页）', { exact: true }).click(); await pause(1000);
    result.finalAnchor = await anchor(); assert.equal(result.finalAnchor.id, result.before.id); assert(Math.abs(result.finalAnchor.offset - result.before.offset) < 1);
    await page.screenshot({ path: fileURLToPath(new URL(`recovery-${mode}.png`, output)) });
    assert(!result.errors.some(error => /resource id.*invalid/.test(error)));
    console.log(JSON.stringify(result));
  } catch (error) { result.failure = error.stack; throw error; }
  finally { await save(`recovery-${mode}.json`, result); await instance.close(); }
}

async function workbenchFontCoverage() {
  const instance = await launch();
  try {
    const {page, cdp} = instance;
    await page.waitForFunction(() => window.laplaceWorkbench && window.laplaceWorkbench.phase() !== 'restoring');
    await page.evaluate(() => {
      const container = document.createElement('div'); container.id = 'font-coverage';
      container.style.cssText = 'position:fixed;inset:50px auto auto 50px;background:white;color:black;padding:24px;z-index:999999;font:36px "MiSans","MiSans TC","MiSans L3",sans-serif';
      for (const [id, text] of [['sc','中文测试'],['tc','\u2f00'],['l3','\u{20000}'],['emoji','🥹❤️👋']]) {
        const span = document.createElement('span'); span.id = 'glyph-'+id; span.textContent = text; span.style.marginRight = '20px';container.append(span);
      }
      document.body.append(container);
    });
    await page.evaluate(() => document.fonts.ready); await pause(500);
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const {root} = await cdp.send('DOM.getDocument'); const result = {};
    for (const id of ['sc','tc','l3','emoji']) {
      const {nodeId} = await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#glyph-'+id});
      result[id] = await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
    }
    assert(result.tc.fonts.some(font => font.isCustomFont && /MiSans/i.test(font.familyName)), 'TC 字符应保留自带字体');
    assert(result.l3.fonts.some(font => font.isCustomFont && /MiSans/i.test(font.familyName)), '生僻字应保留自带字体');
    await save('font-coverage.json',result);
    await page.locator('#font-coverage').screenshot({path:fileURLToPath(new URL('font-coverage.png',output))});
  } finally {await instance.close();}
}

if (process.argv.includes('--workbench-distribution-menu')) await (await import('./validate-distribution-menu.mjs')).validateDistributionMenu({ launch, save, pause, output });
else if (process.argv.includes('--workbench-live-remaining')) await (await import('./validate-live-remaining.mjs')).validateLiveRemaining({ launch, save, pause, output });
else if (process.argv.includes('--workbench-live-functions')) await (await import('./validate-live-functions.mjs')).validateLiveFunctions({ launch, save, pause, output });
else if (process.argv.includes('--workbench-blc-scrollbar')) await (await import('./blc-theme-matrix.mjs')).validateBlcScrollbar({ launch, save, pause });
else if (process.argv.includes('--workbench-blc-native-transitions')) await (await import('./validate-blc-native-transitions.mjs')).validateBlcNativeTransitions({ launch, save, pause });
else if (process.argv.includes('--blc-memory-study')) await (await import('./measure-blc-memory.mjs')).measureBlcMemory({ launch, sample, save, pause });
else if (process.argv.includes('--workbench-blc-layout')) await (await import('./validate-blc-layout.mjs')).validateBlcLayout({ launch, save, output, pause });
else if (process.argv.includes('--workbench-blc')) await (await import('./validate-blc-workbench.mjs')).validateBlcWorkbench({ launch, sample, save, output, pause });
else if (process.argv.includes('--workbench-fonts')) await workbenchFontCoverage();
else if (process.argv.includes('--workbench-recovery')) await workbenchRecovery();
else if (process.argv.includes('--workbench-memory')) await workbenchMemory();
else if (workbenchMode) await workbench();
else if (process.argv.includes('--sheet-lifetime')) await sheetLifetime();
else if (process.argv.includes('--row-presentation')) await rowPresentation();
else if (process.argv.includes('--row-scrolling')) await rowScrolling();
else if (process.argv.includes('--row-memory')) await rowMemory();
else if (process.argv.includes('--positioning')) await positioning();
else if (process.argv.includes('--retention')) await retention();
else if (process.argv.includes('--layers')) await layers();
else if (process.argv.includes('--geometry')) await geometry();
else if (process.argv.includes('--benchmark')) await benchmark();
else if (process.argv.includes('--presentation')) await presentation();
else if (process.argv.includes('--lifecycle')) await lifecycle();
else await operations();
