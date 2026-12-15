import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultArrangement, reservedArea, intersects, placeEvent, motionPreset, outputDisplay } from '../src/events/eventArrangement.ts';

import { initialPreviewSize, randomCanvas } from '../src/obs/obsCanvasSize.ts';

const random = { ...defaultArrangement, mode: 'random' };
const frame = { x: 10, y: 10, width: 980, height: 580 };

test('中央留空只在两侧能排下内容时启用，自定义区域随画面缩放', () => {
  assert.deepEqual(reservedArea(random, 1000, 600, 16), { x: 380, y: 0, width: 240, height: 600 });
  assert.equal(reservedArea(random, 260, 600, 24), undefined);
  assert.equal(reservedArea({ ...random, reserve: 'right' }, 1000, 600, 16).x, 760);
  assert.equal(reservedArea({ ...random, reserve: 'left' }, 1000, 600, 16).x, 0);
  assert.deepEqual(reservedArea({ ...random, reserve: 'custom' }, 500, 300, 16), { x: 190, y: 60, width: 120, height: 240 });
});

test('事件连击尽量保留原位，译文增高后避开其他事件和预留区域', () => {
  const reserved = reservedArea(random, 1000, 600, 16);
  const occupied = [reserved, { x: 10, y: 110, width: 320, height: 180 }];
  const old = { x: 10, y: 10, width: 130, height: 70 };
  const combo = placeEvent(frame, 145, 70, occupied, 12, old);
  assert.equal(combo.x, old.x);
  assert.equal(combo.y, old.y);
  const translated = placeEvent(frame, 150, 150, occupied, 12, combo);
  assert.ok(translated);
  assert.ok(occupied.every(other => !intersects(translated, other, 12)));
  assert.equal(placeEvent(frame, 100, 700, occupied, 12), undefined);
});

test('随机上浮保留淡入淡出，列表保留原预设，动画关闭时停止移动', () => {
  const display = { eventAnimationPreset: 'lift', eventAnimationDurationMs: 200 };
  assert.equal(motionPreset(display, random), 'lift');
  assert.equal(outputDisplay(display, random).eventAnimationPreset, 'fade');
  assert.equal(outputDisplay(display, { ...defaultArrangement, animation: 'slide' }), display);
  assert.equal(outputDisplay(display, { ...random, animation: 'slide' }).eventAnimationPreset, 'slide');
  assert.equal(motionPreset({ ...display, eventAnimationDurationMs: 0 }, random), 'none');
  assert.equal(motionPreset({ ...display, eventAnimationPreset: 'none' }, random), 'none');
});

test('默认使用列表，原生与兼容 OBS 随机预览按画布比例打开', () => {
  assert.equal(defaultArrangement.mode, 'list');
  assert.equal(defaultArrangement.limit, 30);
  assert.equal(defaultArrangement.maxWidth, 400);
  const state = { kind: 'obs', width: 1280, height: 720, content: { snapshot: {}, arrangement: random } };
  const screen = { width: 1920, height: 1080 };
  assert.deepEqual(initialPreviewSize(randomCanvas(state), screen), { width: 960, height: 540 });
  assert.deepEqual(initialPreviewSize({ width: 720, height: 1280 }, screen), { width: 405, height: 720 });
  assert.deepEqual(initialPreviewSize({ width: 960, height: 480 }, { width: 800, height: 600 }), { width: 760, height: 380 });
  for (const mode of ['laplace', 'blivechat', 'blivechat-open']) {
    state.content.snapshot.mode = mode;
    assert.deepEqual(randomCanvas(state), { width: 1280, height: 720 });
    assert.deepEqual(randomCanvas({ ...state, kind: 'compatible', content: { document: {mode}, previewPolicy: {arrangement: random} } }), randomCanvas(state));
  }
  state.content = { arrangement: defaultArrangement, snapshot: {} };
  assert.equal(randomCanvas(state), undefined);
});
