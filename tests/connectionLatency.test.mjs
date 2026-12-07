import test from 'node:test';
import assert from 'node:assert/strict';
import { componentRuntime } from './helpers/componentRuntime.mjs';
import { completeGuardAvatar } from '../src/protocol/guardAvatar.ts';

const tick = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const deferred = () => { let resolve; const promise = new Promise(r => resolve = r); return { promise, resolve }; };
function fixture({ gift, avatar, sdk } = {}) {
  const sockets = [], events = [], updates = [], states = [], records = [];
  class KeepLiveWS extends EventTarget {
    constructor(room, options) { super(); this.options = options; this.connection = { ws: new EventTarget(), live: true }; sockets.push(this); }
    close() { this.closed = true; }
    message(event) { this.dispatchEvent(Object.assign(new Event('msg'), { data: { cmd: 'event', event } })); }
  }
  const context = { sessionId: 'test', nextConnectionId: () => 'connection', record: r => records.push(r) };
  const { exports } = componentRuntime('src/protocol/connection.ts', {
    '@laplace.live/ws': { KeepLiveWS: sdk ?? KeepLiveWS },
    './api': {
      ApiError: class extends Error {}, BiliTransportError: class extends Error {},
      withNetworkRetry: op => op(), describeRequestFailure: () => ({}), keyFromUrl: () => 'key',
      getNav: async () => ({ wbi_img: { img_url: 'img', sub_url: 'sub' } }),
      getRealRoomId: async () => ({ room_id: 101, uid: 1, live_status: 1 }),
      getMasterInfo: async uid => uid === 1 ? { uname: 'anchor' } : await avatar.promise,
      getRoomInfo: async () => undefined, getFinger: async () => 'buvid',
      getDanmuInfo: async () => ({ token: 'private', host_list: [{ host: 'a.example', wss_port: 443 }, { host: 'b.example', wss_port: 443 }] }),
    },
    './gifts': { loadGiftConfig: () => gift?.promise ?? Promise.resolve() },
    './giftEffects': { loadGiftEffectResources: async () => {} },
    './guardAvatar': { completeGuardAvatar },
    './types': { MsgType: { GuardBuy: 3, LiveStart: 22, LiveEnd: 23, RoomLock: 30 } },
    './adapter': { adapt: data => data.event },
    './laplaceCompatibility': { adaptLaplaceStateMessage: () => null },
    '../events/activityLifecycle': { activityFactFromMessage: () => null },
    './adaptationDiagnostics': { classifyAdaptationResult: () => ({ outcome: 'accepted' }) },
    '../diagnostics/diagnosticLogger': { getDiagnosticContext: () => context },
    '../diagnostics/sourceLogger': { sourceDiagnosticLogger: { record() {} } },
    '../diagnostics/featureDiagnostics': { recordFeatureDiagnostic() {} },
    '../archive/archiveDiagnostics.ts': { recordArchiveSourceEvent() {} },
  });
  const connection = new exports.DanmuConnection({ onEvent: e => events.push(e), onEventUpdate: e => updates.push(e), onState: s => states.push(s) }, context);
  return { connection, sockets, events, updates, states, records, connect: () => connection.connect({ roomIdInput: '101', uid: 7, cookie: '' }) };
}

test('礼物资源慢请求不阻塞弹幕连接', async () => {
  const gift = deferred(), f = fixture({ gift });
  const connecting = f.connect(); await tick();
  try { assert.equal(f.sockets.length, 1); }
  finally { gift.resolve(); await connecting; f.connection.disconnect(); }
});

test('购买事件立即交付，头像完成后只更新，不重复交付购买', async () => {
  const avatar = deferred(), f = fixture({ avatar }); await f.connect();
  const event = { id: 'guard', roomId: 101, msgType: 3, user: { uid: '2' } };
  f.sockets[0].message(event);
  assert.equal(f.events.length, 1);
  avatar.resolve({ face: 'https://example.com/avatar' }); await tick();
  assert.equal(f.events.length, 1); assert.equal(f.updates.length, 1);
  assert.equal(f.updates[0].user.avatar, 'https://example.com/avatar');
  f.connection.disconnect();
});

test('底层e错误更新连接状态，关闭后切换平台下一个节点', async () => {
  const f = fixture(); await f.connect(); const ws = f.sockets[0];
  ws.dispatchEvent(new Event('e'));
  assert.equal(f.states.at(-1).status, 'reconnecting');
  ws.dispatchEvent(new Event('close'));
  assert.equal(ws.options.address, 'wss://b.example:443/sub');
  ws.dispatchEvent(new Event('close'));
  assert.equal(ws.options.address, 'wss://a.example:443/sub');
  f.connection.disconnect();
});

test('主动断开不轮换节点，迟到头像不更新旧连接', async () => {
  const avatar = deferred(), f = fixture({ avatar }); await f.connect();
  const ws = f.sockets[0]; ws.message({ id: 'g', roomId: 101, msgType: 3, user: { uid: '2' } });
  f.connection.disconnect(); ws.dispatchEvent(new Event('close')); avatar.resolve({ face: 'avatar' }); await tick();
  assert.equal(ws.options.address, 'wss://a.example:443/sub'); assert.equal(f.updates.length, 0);
});

test('实际连接库重连工厂使用切换后的平台节点', async t => {
  const { KeepLiveWS } = await import('@laplace.live/ws/browser');
  const original = globalThis.WebSocket, opened = [];
  class Socket extends EventTarget {
    constructor(address) { super(); this.url = address; opened.push(this); }
    close() { this.dispatchEvent(new Event('close')); }
    send() {}
  }
  globalThis.WebSocket = Socket;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture({ sdk: KeepLiveWS });
  try {
    await f.connect(); assert.equal(opened[0].url, 'wss://a.example:443/sub');
    opened[0].close(); t.mock.timers.tick(3000);
    assert.equal(opened[1].url, 'wss://b.example:443/sub');
    opened[1].close(); t.mock.timers.tick(3000);
    assert.equal(opened[2].url, 'wss://a.example:443/sub');
  } finally { f.connection.disconnect(); t.mock.timers.reset(); globalThis.WebSocket = original; }
});
