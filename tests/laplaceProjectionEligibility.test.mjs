import test from 'node:test';
import assert from 'node:assert/strict';
import { canProjectLaplaceEvent } from '../src/compat/laplace/projectionEligibility.ts';
import { MsgType } from '../src/protocol/eventTypeCodes.ts';

test('历史事件判断不访问或复制完整呈现载荷', () => {
  const event = { roomId: 1, msgType: MsgType.Danmu, laplace: { event: { type: 'message', get message() { throw new Error('不能展开呈现载荷'); } } } };
  assert.equal(canProjectLaplaceEvent(event, 1), true);
  assert.equal(canProjectLaplaceEvent(event, 2), false);
});
test('纯原生事件仅在具备对应内容时进入兼容投影', () => {
  assert.equal(canProjectLaplaceEvent({ roomId: 1, msgType: MsgType.Danmu }, 1), true);
  assert.equal(canProjectLaplaceEvent({ roomId: 1, msgType: MsgType.SuperChat }, 1), false);
  assert.equal(canProjectLaplaceEvent({ roomId: 1, msgType: MsgType.SuperChat, sc: { price: 30 } }, 1), true);
  assert.equal(canProjectLaplaceEvent({ roomId: 1, msgType: MsgType.GuardBuy, guard: { level: 1 } }, 1), true);
  assert.equal(canProjectLaplaceEvent({ roomId: 1, msgType: 999999 }, 1), false);
});
test('合并更新、无源事件和 notice 不产生呈现对象', () => {
  for (const patch of [{ isComboUpdate: true }, { laplace: { sourceCommand: 'COMBO_SEND' } }, { laplace: {} }, { laplace: { event: { type: 'notice' } } }]) {
    assert.equal(canProjectLaplaceEvent({ roomId: 1, msgType: MsgType.Danmu, ...patch }, 1), false);
  }
});
