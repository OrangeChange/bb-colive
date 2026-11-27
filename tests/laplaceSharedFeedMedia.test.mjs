import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedFeedMedia } from '../src/compat/laplace/sharedFeedMedia.ts';

test('回复者和接收者没有头像时，不使用发送者头像', () => {
  const event = { uid: 10, avatar: '/sender.png', reply: { uid: 20 }, receiver: { uid: 30 } };
  const avatar = uid => `https://workers.laplace.cn/bilibili/avatar/${uid}?size=320`;
  assert.equal(sharedFeedMedia(avatar(10), event), '/sender.png');
  assert.equal(sharedFeedMedia(avatar(20), event), undefined);
  assert.equal(sharedFeedMedia(avatar(30), event), undefined);
  assert.equal(sharedFeedMedia(`${avatar(10)}&isRoom=1`, event), undefined);
  event.reply.avatar = '/reply.png'; event.receiver.face = '/receiver.png';
  assert.equal(sharedFeedMedia(avatar(20), event), '/reply.png');
  assert.equal(sharedFeedMedia(avatar(30), event), '/receiver.png');
});

test('礼物资源按房间和礼物身份匹配', () => {
  const event = { origin: 123, giftId: 8, giftIcon: '/gift.png' };
  assert.equal(sharedFeedMedia('https://workers.laplace.cn/bilibili/room-gift-config/123?gift=8', event), '/gift.png');
  assert.equal(sharedFeedMedia('https://workers.laplace.cn/bilibili/room-gift-config/123?gift=9', event), undefined);
  assert.equal(sharedFeedMedia('https://workers.laplace.cn/bilibili/room-gift-config/456?gift=8', event), undefined);
});
