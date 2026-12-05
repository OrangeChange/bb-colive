import test from 'node:test';
import assert from 'node:assert/strict';
const history = await import('../src/updates/releaseHistory.ts').catch(() => ({}));

test('最新在线说明优先于缓存，离线保留最近说明', async () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const bundled = [{ version: '1.7.1', notes: '随包', publishedAt: '2026-12-01' }];
  const remote = [{ version: '1.7.1', notes: '最新说明', publishedAt: '2026-12-04' }];
  const online = await history.loadReleaseHistory('foreign', bundled, async () => remote, storage);
  assert.deepEqual(online.releases[0], remote[0]);
  const offline = await history.loadReleaseHistory('foreign', bundled, async () => { throw Error('offline'); }, storage);
  assert.deepEqual(offline.releases[0], remote[0]);
});

test('更新历史按数字版本排序，同版本保留随包译文并补齐发布日期', () => {
  assert.equal(typeof history.mergeReleaseHistory, 'function');
  const result = history.mergeReleaseHistory(
    [{ version: '1.7.1', notes: '随包四语', publishedAt: '' }],
    [{ version: 'v1.7.1', notes: '', publishedAt: '2026-12-04T23:36:14Z' },
      { version: '1.10.0', notes: '新版本', publishedAt: '' },
      { version: '1.6.0', notes: '旧版本', publishedAt: '' }],
  );
  assert.deepEqual(result.map(item => item.version), ['1.10.0', '1.7.1', '1.6.0']);
  assert.equal(result[1].notes, '随包四语');
  assert.equal(result[1].publishedAt, '2026-12-04T23:36:14Z');
});

test('联网失败保留同线路缓存与随包说明，重试成功后更新缓存', async () => {
  assert.equal(typeof history.loadReleaseHistory, 'function');
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const bundled = [{ version: '1.7.1', notes: '随包', publishedAt: '' }];
  const remote = [{ version: '1.4.0', notes: '在线历史', publishedAt: '2026-11-26T13:56:12Z' }];
  await history.loadReleaseHistory('foreign', bundled, async () => remote, storage);
  const offline = await history.loadReleaseHistory('foreign', bundled, async () => { throw Error('offline'); }, storage);
  assert.equal(offline.offline, true);
  assert.deepEqual(offline.releases.map(item => item.version), ['1.7.1', '1.4.0']);
  const domestic = await history.loadReleaseHistory('domestic', bundled, async () => { throw Error('403'); }, storage);
  assert.deepEqual(domestic.releases.map(item => item.version), ['1.7.1']);
  const retry = await history.loadReleaseHistory('foreign', bundled, async () => [...remote, { version: '1.8.0', notes: '更新', publishedAt: '' }], storage);
  assert.equal(retry.offline, false);
  assert.equal(retry.releases[0].version, '1.8.0');
});

test('缓存损坏或不可写仍可阅读发布说明', async () => {
  assert.equal(typeof history.loadReleaseHistory, 'function');
  const storage = { getItem: () => '{', setItem: () => { throw Error('quota'); } };
  const result = await history.loadReleaseHistory('domestic', [], async () => [{version:'1.7.1', notes:'内容',publishedAt:''}], storage);
  assert.equal(result.offline, false);
  assert.equal(result.releases[0].notes, '内容');
});
