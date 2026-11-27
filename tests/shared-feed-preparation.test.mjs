import test from 'node:test';
import assert from 'node:assert/strict';
import { createSharedFeedPreparation } from '../src/compat/sharedFeedPreparation.ts';
import { createSharedFeedSequence } from '../src/compat/laplace/sharedFeedSequence.ts';

test('失败后重试真实重新准备，五个分区共享状态且并发重试只执行一次', async () => {
  let calls = 0;
  let finish;
  const preparation = createSharedFeedPreparation(async () => {
    calls++;
    if (calls === 1) throw new Error('network');
    await new Promise(resolve => { finish = resolve; });
  });
  const partitions = Array.from({ length: 5 }, () => []);
  const unsubscribes = partitions.map(states => preparation.subscribe(() => states.push(preparation.getSnapshot())));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(preparation.getSnapshot(), 'error');
  for (let i = 0; i < 5; i++) preparation.retry();
  assert.equal(calls, 2);
  assert.equal(preparation.getSnapshot(), 'loading');
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(preparation.getSnapshot(), 'ready');
  for (const states of partitions) assert.deepEqual(states, ['error', 'loading', 'ready']);
  preparation.retry();
  assert.equal(calls, 2);
  unsubscribes.forEach(unsubscribe => unsubscribe());
});

test('同ID事件对象更新保持原始序号，新ID递增', () => {
  const sequence = createSharedFeedSequence();
  const event = { id: 'first', type: 'danmaku', roomId: 1, ts: 100, text: 'hello' };
  assert.equal(sequence(event), 1);
  assert.equal(sequence({ ...event, danmuDeleted: true }), 1);
  assert.equal(sequence({ ...event, id: 'second' }), 2);
  assert.equal(sequence({ ...event, text: 'updated' }), 1);
});

test('远程导入失败后重新请求，成功时恢复层顺序和相对资源', async () => {
  const { createServer } = await import('node:http');
  const { expandSharedFeedImports, prepareSharedFeedTheme } = await import('../src/compat/laplace/sharedFeedTheme.ts');
  let calls = 0;
  const server = createServer((_request, response) => {
    calls++;
    if (calls === 1) { response.writeHead(503); response.end('unavailable'); }
    else { response.writeHead(200, { 'Content-Type': 'text/css' }); response.end('.message { background: url(./images/chat.png); color: red; }'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/`;
    const source = '@layer default,custom; @import "theme.css" layer(custom);';
    const theme = prepareSharedFeedTheme(source);
    const preparation = createSharedFeedPreparation(async () => {
      const expanded = await expandSharedFeedImports(source, async url => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`CSS ${response.status}`);
        return response.text();
      }, base);
      Object.assign(theme, prepareSharedFeedTheme(expanded));
    });
    const waitFor = state => preparation.getSnapshot() === state ? Promise.resolve() : new Promise(resolve => {
      const unsubscribe = preparation.subscribe(() => { if (preparation.getSnapshot() === state) { unsubscribe(); resolve(); } });
    });
    await waitFor('error');
    preparation.retry();
    await waitFor('ready');
    assert.equal(calls, 2);
    assert.deepEqual(theme.remoteImports, []);
    assert.match(theme.css, /@layer default,custom/);
    assert.match(theme.css, /@layer custom/);
    assert.ok(theme.css.includes(`${base}images/chat.png`));
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
