import test from 'node:test';
import assert from 'node:assert/strict';
import { componentRuntime } from './helpers/componentRuntime.mjs';

for (const [mode, resolveName, factoryName, runtimeName] of [
  ['laplace', 'resolveLaplaceLiveRender', 'createLaplaceSharedFeed', 'laplaceThemeRuntime'],
  ['blivechat', 'resolveBlivechatLiveRender', 'createBlivechatSharedFeed', 'blivechatThemeRuntime'],
  ['openlive', 'resolveOpenLiveLiveRender', 'createOpenLiveSharedFeed', 'openLiveThemeRuntime'],
]) {
  test(`${mode} 正式现场入口使用共享列表，其他输出保持原路径`, () => {
    const previous = () => null, shared = () => null;
    const published = { document: { themeId: 'theme' } };
    let current = previous, snapshot = published;
    const calls = [];
    const runtime = { resolve: () => current, snapshot: id => { calls.push(id); return snapshot; } };
    const factory = (value, roomId) => { assert.equal(value, published); assert.equal(roomId, 123); return shared; };
    const ports = {};
    for (const name of ['laplace', 'blivechat', 'openlive']) {
      ports[`./${name}/runtime`] = { [runtimeName]: runtime };
      ports[`./${name}/${name === 'laplace' ? 'Laplace' : name === 'blivechat' ? 'Blivechat' : 'OpenLive'}SharedFeed`] = { [factoryName]: factory };
    }
    const resolve = componentRuntime('src/compat/liveSharedRenderer.ts', ports).exports[resolveName];
    const context = { target: 'live', targetId: 'live', placement: 'main', roomId: 123 };
    assert.equal(resolve(context), shared);
    assert.deepEqual(calls, ['live']);
    for (const change of [{ target: 'obs' }, { target: 'windows' }, { placement: 'sticky' }, { placement: 'detail' }]) {
      assert.equal(resolve({ ...context, ...change }), previous);
    }
    assert.deepEqual(calls, ['live']);
    current = undefined;
    assert.equal(resolve(context), undefined);
    assert.deepEqual(calls, ['live']);
    current = previous; snapshot = undefined;
    assert.equal(resolve(context), previous);
  });
}
