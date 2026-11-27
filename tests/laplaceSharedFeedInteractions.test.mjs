import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { resolveAsset, assetLedger } from '../src/compat/laplace/renderer/runtime-context.mjs';

test('同页资源解析不保留真实直播的诊断 URL', () => {
  const before = assetLedger.size;
  for (let index = 0; index < 1000; index++) {
    const url = `https://i0.hdslb.com/bfs/face/test-${index}.jpg`;
    assert.equal(resolveAsset(url, false), url);
  }
  assert.equal(assetLedger.size, before);
});
test('源事件中的人物与礼物图标沿用宿主动作', async () => {
  const server = await createServer({ configFile: false, esbuild: { jsx: 'automatic' }, server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'silent' });
  try {
    const { compatibleActionFromElement } = await server.ssrLoadModule('/src/compat/CompatibleEventRenderer.tsx');
    const root = {};
    const user = { parentElement: root, matches: selector => selector === '[data-user-uid]', getAttribute: name => name === 'data-user-uid' ? '20' : null };
    assert.deepEqual(compatibleActionFromElement(user, root), { type: 'filter-user', uid: '20' });
    const gift = { parentElement: root, matches: selector => selector === '.gift-image-wrap', getAttribute: () => null };
    assert.equal(compatibleActionFromElement(gift, root), 'gift-effect');
  } finally { await server.close(); }
});
