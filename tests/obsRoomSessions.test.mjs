import test from "node:test";
import assert from "node:assert/strict";
let createRoomSessions;
try {
  ({ createRoomSessions } = await import("../src/obs/obsRoomSessions.ts"));
} catch (error) {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
}
test('头像补全只通知仍持有连接的使用者，不重走购买事件', async () => {
  let callbacks; const events = [], updates = [];
  const sessions = createRoomSessions({ resolveRoom: async () => 101, create: cb => {
    callbacks = cb; return { connect: async () => {}, disconnect() {}, anchor: null, isConnected: true };
  } });
  const a = await sessions.acquire({ roomIdInput: '101', uid: 1, cookie: '' }, { onState() {}, onEvent: e => events.push(e), onEventUpdate: e => updates.push(e) });
  callbacks.onEventUpdate({ id: 'guard', roomId: 101 });
  assert.equal(events.length, 0); assert.equal(updates.length, 1);
  a.release(); callbacks.onEventUpdate({ id: 'guard', roomId: 101 }); assert.equal(updates.length, 1);
});

test("同房连接共享且释放其中一个使用者不会断开其他输出", async () => {
  assert.equal(typeof createRoomSessions, "function");
  let created = 0,
    disconnected = 0,
    callbacks;
  const sessions = createRoomSessions({
    resolveRoom: async (input) => (Number(input) == 7 ? 700 : Number(input)),
    create: (cb) => {
      created++;
      callbacks = cb;
      return {
        connect: async () => {},
        disconnect() {
          disconnected++;
        },
        anchor: null,
        isConnected: true,
      };
    },
  });
  const first = [],
    second = [];
  const a = await sessions.acquire(
    { roomIdInput: "7", cookie: "", uid: 1 },
    { onEvent: (e) => first.push(e.id), onState() {} },
  );
  const b = await sessions.acquire(
    { roomIdInput: "700", cookie: "", uid: 1 },
    { onEvent: (e) => second.push(e.id), onState() {} },
  );
  assert.equal(created, 1);
  callbacks.onEvent({ id: "a" });
  a.release();
  callbacks.onEvent({ id: "b" });
  assert.deepEqual(first, ["a"]);
  assert.deepEqual(second, ["a", "b"]);
  assert.equal(disconnected, 0);
  b.release();
  assert.equal(disconnected, 1);
});
test("不同房间事件互不影响", async () => {
  assert.equal(typeof createRoomSessions, "function");
  const sources = new Map();
  const sessions = createRoomSessions({
    resolveRoom: async (input) => Number(input),
    create: (cb) => ({
      connect: async (p) => {
        sources.set(p.roomIdInput, cb);
      },
      disconnect() {},
      anchor: null,
      isConnected: true,
    }),
  });
  const received = [];
  await sessions.acquire(
    { roomIdInput: "1", cookie: "", uid: 1 },
    { onEvent: (e) => received.push("1:" + e.id), onState() {} },
  );
  await sessions.acquire(
    { roomIdInput: "2", cookie: "", uid: 1 },
    { onEvent: (e) => received.push("2:" + e.id), onState() {} },
  );
  sources.get("1").onEvent({ id: "x" });
  assert.deepEqual(received, ["1:x"]);
});

test("初始化失败后再次订阅会重试，并保留已有订阅者", async () => {
  let attempts = 0;
  const states = [];
  const sessions = createRoomSessions({
    resolveRoom: async () => 1,
    create: (cb) => ({
      connect: async () => {
        attempts++;
        if (attempts === 1) throw new Error("network");
        cb.onState({ status: "connected", roomId: 1 });
      },
      disconnect() {},
      anchor: null,
      isConnected: false,
    }),
  });
  const a = await sessions.acquire(
    { roomIdInput: "1", cookie: "", uid: 1 },
    { onEvent() {}, onState: (s) => states.push(s.status) },
  );
  await a.ready;
  const b = await sessions.acquire(
    { roomIdInput: "1", cookie: "", uid: 1 },
    { onEvent() {}, onState() {} },
  );
  await b.ready;
  assert.equal(attempts, 2);
  assert.equal(states.at(-1), "connected");
  a.release();
  b.release();
});

test('共享连接重放最新开下播状态，不提前向原订阅者发布状态', async () => {
  const { MsgType } = await import('../src/protocol/types.ts');
  let source;
  const sessions = createRoomSessions({
    resolveRoom: async () => 101,
    create: cb => { source = cb; return { connect: async () => {}, disconnect() {}, anchor: null, isConnected: true }; },
  });
  const states = [];
  const first = await sessions.acquire({ roomIdInput: '101', cookie: '', uid: 1 }, {
    onState: state => states.push(state), onEvent() {},
  });
  source.onState({ status: 'connected', roomId: 101, liveStatus: 1, liveStartedAt: 1700000000000 });
  source.onEvent({ id: 'end', roomId: 101, msgType: MsgType.LiveEnd, ts: 1700000100000 });
  assert.equal(states.length, 1);
  let replay;
  const second = await sessions.acquire({ roomIdInput: '101', cookie: '', uid: 1 }, {
    onState: state => { replay = state; }, onEvent() {},
  });
  second.replay();
  assert.equal(replay.liveStatus, 0);
  source.onEvent({ id: 'start', roomId: 101, msgType: MsgType.LiveStart, ts: 1700000200000,
    liveIdentity: { sourceLiveStartedAt: 1700000200000 } });
  second.replay();
  assert.equal(replay.liveStatus, 1);
  assert.equal(replay.liveStartedAt, 1700000200000);
  first.release(); second.release();
});

test("断开前收到的资料不能串场，现场与 OBS 共用房间刷新并保留变更", async () => {
  const {MsgType} = await import("../src/protocol/types.ts");
  let source, resolveOld, calls = 0;
  const reports = [], main = [], obs = [];
  const sessions = createRoomSessions({
    resolveRoom: async () => 101,
    create: cb => {source = cb; return { connect: async()=>{}, disconnect(){} };},
    report: (outcome,data) => reports.push({outcome,...data}),
    loadInfo: async () => ++calls === 1 ? new Promise(resolve => {resolveOld = resolve;})
      : {title:"本场",coverUrl:"private-cover",liveStartTime:1234},
  });
  const join = results => sessions.acquire({roomIdInput:"101",cookie:"private-cookie"},
    {onState:(state,start)=>results.push([state.title,state.coverUrl,start]),onEvent(){}});
  const a = await join(main), b = await join(obs);
  const old = {roomId:101,status:"connected",title:"旧",coverUrl:"old",liveStatus:0};
  const wait = () => new Promise(r=>setTimeout(r,260));
  source.onState(old);
  sessions.refreshRoom(202);
  sessions.refreshRoom(101);
  source.onEvent({roomId:101,msgType:MsgType.RoomChange,stats:{roomTitle:"改名"}});
  source.onState(old);
  assert.equal(main.at(-1)[0],"改名");
  await wait();
  assert.equal(calls,1);
  source.onEvent({roomId:101,msgType:MsgType.LiveStart,liveIdentity:{sourceLiveStartedAt:1234}});
  sessions.refreshRoom(101);
  await wait();
  assert.deepEqual(main.at(-1),["本场","private-cover",1234]);
  resolveOld({title:"旧",coverUrl:"old"});
  await wait();
  assert.equal(calls,2);
  assert.deepEqual(main,obs);
  assert.equal(reports.at(-1).reason,"superseded");
  assert.doesNotMatch(JSON.stringify(reports),/private|本场|改名/);
  source.onState({...old,liveStatus:1,liveStartedAt:1234});
  assert.deepEqual(obs.at(-1),["本场","private-cover",undefined]);
  sessions.refreshRoom(101);
  a.release(); b.release();
  await wait();
  assert.equal(calls,2);
});

test("外部开播状态触发确认，旧场返回不能写入，失败后仅重试一次", async () => {
  let source, calls=0;
  const states=[], reports=[];
  const sessions=createRoomSessions({
    resolveRoom:async()=>101, create:cb=>{source=cb;return {connect:async()=>{},disconnect(){}};},
    loadInfo:async()=>({title:"不应采用",liveStartTime:++calls}),
    report:(outcome,data)=>reports.push({outcome,...data}),
  });
  const lease=await sessions.acquire({roomIdInput:"101",cookie:""},{onEvent(){},onState:s=>states.push(s)});
  source.onState({roomId:101,status:"connected",liveStatus:0});
  source.onState({roomId:101,status:"connected",liveStatus:1,liveStartedAt:1010});
  await new Promise(r=>setTimeout(r,1850));
  assert.equal(calls,2);
  assert.equal(states.length,2);
  assert.equal(reports.at(-1).reason,"identity-mismatch");
  assert.equal(reports.at(-1).outcome,"failure");
  lease.release();
});

test("开播前保存刷新标题与封面，断线期间的外部修改在重连后同步", async () => {
  let source, latest;
  const requests = [];
  const sessions = createRoomSessions({
    resolveRoom: async () => 101,
    create: cb => { source = cb; return { connect: async () => {}, disconnect() {} }; },
    loadInfo: async () => ({ title: "标题" + requests.length, coverUrl: "封面" + requests.length }),
    report: (outcome, data) => { if (outcome === "started") requests.push(data.source); },
  });
  const lease = await sessions.acquire({ roomIdInput: "101", cookie: "" },
    { onEvent() {}, onState: state => { latest = state; } });
  const old = { roomId: 101, status: "connected", liveStatus: 0, title: "旧", coverUrl: "旧图" };
  source.onState(old);
  sessions.refreshRoom(101);
  await new Promise(resolve => setTimeout(resolve, 260));
  source.onState(old);
  assert.deepEqual([latest.title, latest.coverUrl], ["标题1", "封面1"]);
  source.onState({ status: "reconnecting" });
  source.onState({ status: "connecting" });
  source.onState(old);
  await new Promise(resolve => setTimeout(resolve, 260));
  assert.deepEqual(requests, ["saved", "reconnected"]);
  assert.deepEqual([latest.title, latest.coverUrl], ["标题2", "封面2"]);
  lease.release();
});
