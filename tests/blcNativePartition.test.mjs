import test from 'node:test';
import assert from 'node:assert/strict';
import { isBlcNativePartition } from '../src/compat/blivechat/nativePartition.ts';

const events = [{ kind: 'fallback' }, { kind: 'omit' }, { kind: 'render' }];
const renderer = mode => Object.assign(() => null, {
  rootProps: { rendererMode: mode }, eventDecision: event => event.kind,
});

test('现场的两种BLC共享分区仅在全部保留事件为原生回退时使用分区隔离', () => {
  for (const mode of ['blivechat-shared-feed', 'openlive-shared-feed']) {
    const render = renderer(mode);
    assert.equal(isBlcNativePartition(render, events, [0, 1], true), true);
    assert.equal(isBlcNativePartition(render, events, [0, 2], true), false);
    assert.equal(isBlcNativePartition(render, events, [1], true), false);
    assert.equal(isBlcNativePartition(render, events, [], true), false);
    assert.equal(isBlcNativePartition(render, events, [0], false), false);
  }
});

test('其他入口与未声明事件决策的渲染器保持现有路径', () => {
  for (const render of [undefined, renderer('blivechat-source'), renderer('laplace-shared-feed'), Object.assign(() => null, { rootProps: { rendererMode: 'blivechat-shared-feed' } })]) {
    assert.equal(isBlcNativePartition(render, events, [0], true), false);
  }
});

test('分区判断检查全部投影事件，追加来源事件后转为混排，移除后恢复纯原生', () => {
  const render = renderer('openlive-shared-feed');
  assert.equal(isBlcNativePartition(render, events, [0], true), true);
  assert.equal(isBlcNativePartition(render, events, [0, 2], true), false);
  assert.equal(isBlcNativePartition(render, events, [0], true), true);
});
