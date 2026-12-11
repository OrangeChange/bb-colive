import test from "node:test";
import assert from "node:assert/strict";
import { createDebugRuntime } from "../src/debug/debugRuntime.ts";
import {
  debugEventKinds,
  createDebugEventConfig,
} from "../src/debug/debugModel.ts";
test("正式配置逐条发送并保留实际运行记录", () => {
  const { config, preset } = fixture();
  let tick;
  const r = createDebugRuntime({
    set: (fn) => ((tick = fn), 1),
    clear: () => {
      tick = undefined;
    },
  });
  r.enter();
  assert.deepEqual(r.start(config, preset), []);
  assert.equal(r.getSnapshot().records.length, 1);
  assert.equal(r.getSnapshot().records[0].events[0].text, "你好");
  assert.equal(r.getSnapshot().status, "completed");
});
test("所有正式事件类型均生成协议事件", () => {
  const { config } = fixture(debugEventKinds);
  const r = createDebugRuntime({ set: () => 1, clear: () => {} });
  r.enter();
  for (const e of config.events) {
    if (
      [
        "recall",
        "scDelete",
        "lotteryAward",
        "pocketAward",
        "lotteryEnd",
      ].includes(e.type)
    )
      continue;
    assert.deepEqual(r.sendOne(config, e.id), [], e.type);
    assert.ok(
      r.getSnapshot().records.at(-1).events.length ||
        r.getSnapshot().records.at(-1).updates?.length,
      e.type,
    );
  }
});
function harness() {
  let now = 0,
    sequence = 0;
  const tasks = new Map();
  const r = createDebugRuntime(
    {
      set: (fn, ms) => {
        tasks.set(++sequence, { fn, at: now + ms });
        return sequence;
      },
      clear: (id) => tasks.delete(id),
    },
    { now: () => now, random: () => 0 },
  );
  return {
    r,
    tasks,
    next() {
      const [id, t] = [...tasks].sort((a, b) => a[1].at - b[1].at)[0];
      tasks.delete(id);
      now = t.at;
      t.fn();
    },
    advance(ms) {
      now += ms;
    },
  };
}
test("暂停保持剩余间隔，退出阻断过期回调", () => {
  const h = harness(),
    { r } = h;
  const { config, preset } = fixture();
  preset.steps[0].events[0].count = 3;
  r.enter();
  r.start(config, preset);
  const stale = [...h.tasks.values()][0].fn;
  h.advance(50);
  r.pause();
  h.advance(1000);
  r.resume();
  assert.equal([...h.tasks.values()][0].at, 1200);
  h.next();
  assert.equal(r.getSnapshot().sent, 2);
  r.exit();
  stale();
  assert.equal(r.getSnapshot().sent, 2);
});
test("连送按间隔发出增量与累计校正，收益正确", () => {
  const h = harness(),
    { r } = h;
  const { config, preset } = fixture(["gift"]);
  Object.assign(config.events[0].data, {
    combo: true,
    comboCount: 3,
    comboInterval: 50,
    comboMode: "both",
  });
  r.enter();
  r.start(config, preset);
  assert.equal(r.getSnapshot().eventCount, 1);
  while (h.tasks.size) h.next();
  const es = r.getSnapshot().records[0].events;
  assert.equal(es.length, 4);
  assert.equal(es[3].gift.paymentRmb, 6);
  assert.equal(es[3].comboFinalized, true);
  assert.equal(es[0].comboId, es[3].comboId);
  assert.deepEqual(
    es.map((e) => e.ts),
    [0, 50, 100, 150],
  );
});
test("持续发送在时长到期结束，不提前少发一条", () => {
  const h = harness(),
    { r } = h;
  const { config, preset } = fixture();
  Object.assign(preset.steps[0], {
    mode: "continuous",
    minutes: 0.01,
    interval: 200,
  });
  r.enter();
  r.start(config, preset);
  while (h.tasks.size) h.next();
  assert.equal(r.getSnapshot().sent, 3);
  assert.equal(r.getSnapshot().status, "completed");
});
test("发送回调退出时仍记录实际已送事件并停止连送", () => {
  const h = harness(),
    { r } = h;
  const { config, preset } = fixture(["gift"]);
  Object.assign(config.events[0].data, { combo: true, comboCount: 3 });
  r.enter();
  r.subscribeEvents(() => r.exit());
  r.start(config, preset);
  assert.equal(h.tasks.size, 0);
  assert.equal(r.getSnapshot().eventCount, 1);
  assert.equal(r.getSnapshot().records[0].events.length, 1);
});
import { fixture } from "./debugFixtures.mjs";
import { mergeGiftInto } from "../src/events/giftMerge.ts";
test("盲盒连送校正不重复累计实付与开出价值", () => {
  const h = harness();
  const { config, preset } = fixture(["blindGift"]);
  Object.assign(config.events[0].data, {
    blindId: 9,
    blindName: "盲盒",
    blindPrice: 1,
    boxes: 2,
    combo: true,
    comboCount: 3,
    comboMode: "both",
  });
  h.r.enter();
  h.r.start(config, preset);
  while (h.tasks.size) h.next();
  assert.equal(h.r.getSnapshot().records[0].events[0].gift.count, 1);
  assert.equal(
    h.r.getSnapshot().records[0].events.filter((e) => !e.isComboUpdate).length,
    6,
  );
  const rows = [];
  for (const e of h.r.getSnapshot().records[0].events)
    if (!mergeGiftInto(rows, e)) rows.push(e);
  assert.equal(
    rows.reduce((n, e) => n + e.gift.paymentRmb, 0),
    6,
  );
  assert.equal(
    rows.reduce((n, e) => n + e.gift.totalRmb, 0),
    12,
  );
});
test("暂停连送后恢复仍发送剩余礼物", () => {
  const h = harness();
  const { config, preset } = fixture(["gift"]);
  Object.assign(config.events[0].data, {
    combo: true,
    comboCount: 2,
    comboInterval: 50,
    comboMode: "sends",
  });
  h.r.enter();
  h.r.start(config, preset);
  h.r.pause();
  h.advance(1000);
  h.r.resume();
  while (h.tasks.size) h.next();
  assert.equal(h.r.getSnapshot().eventCount, 2);
  assert.equal(h.r.getSnapshot().status, "completed");
});
test("指定来源的回复和撤回关联真实弹幕", () => {
  const h = harness();
  const { config, preset } = fixture(["chat", "reply", "recall"]);
  preset.steps[0].events = [preset.steps[0].events[0]];
  const first = preset.steps[0];
  for (let i = 1; i < 3; i++)
    preset.steps.push({
      ...first,
      id: "s" + i,
      events: [
        {
          id: "row" + i,
          eventId: config.events[i].id,
          count: 1,
          weight: 1,
          sourceStepId: first.id,
        },
      ],
    });
  h.r.enter();
  h.r.start(config, preset);
  while (h.tasks.size) h.next();
  const records = h.r.getSnapshot().records;
  assert.equal(records[1].events[0].replyTo.uid, records[0].user.uid);
  assert.equal(records[2].events[0].recallTarget, records[0].events[0].id);
});

test("同批观众身份修改延续至后续消息", () => {
  const h = harness();
  const { config, preset } = fixture(["guard", "chat"]);
  config.groups[0].count = 2;
  Object.assign(preset.steps[0], { overrideViewers: true, viewerCount: 2 });
  preset.steps[0].events = [{ ...preset.steps[0].events[0], count: 2 }];
  config.events[0].data.guardLevel = 3;
  preset.steps.push({
    ...preset.steps[0],
    id: "after",
    viewerSourceStepId: preset.steps[0].id,
    events: [
      { ...preset.steps[0].events[0], eventId: config.events[1].id, count: 2 },
    ],
  });
  h.r.enter();
  h.r.start(config, preset);
  while (h.tasks.size) h.next();
  const rs = h.r.getSnapshot().records;
  assert.deepEqual(
    rs
      .slice(0, 2)
      .map((r) => r.user.uid)
      .sort(),
    rs
      .slice(2)
      .map((r) => r.user.uid)
      .sort(),
  );
  assert.ok(rs.slice(2).every((r) => r.events[0].user.guardLevel === 3));
});
test("系统事件无观众也可以运行", () => {
  const h = harness();
  const { config, preset } = fixture(["warning"]);
  config.groups = [];
  h.r.enter();
  assert.deepEqual(h.r.start(config, preset), []);
  assert.equal(h.r.getSnapshot().sent, 1);
});
test("观众人数确定不足时开始前拒绝发送", () => {
  const h = harness();
  const { config, preset } = fixture();
  Object.assign(preset.steps[0], { overrideViewers: true, viewerCount: 11 });
  h.r.enter();
  assert.equal(
    h.r.start(config, preset)[0].key,
    "debugPanel.issue.viewersInsufficient",
  );
  assert.equal(h.r.getSnapshot().eventCount, 0);
});
test("中奖观众不足时停止并报告来源不足", () => {
  const h = harness();
  const { config, preset } = fixture(["lotteryStart", "chat", "lotteryAward"]);
  const first = preset.steps[0];
  first.events = [first.events[0]];
  preset.steps.push(
    {
      ...first,
      id: "join",
      events: [
        { id: "join", eventId: config.events[1].id, count: 1, weight: 1 },
      ],
    },
    {
      ...first,
      id: "award",
      events: [
        {
          id: "award",
          eventId: config.events[2].id,
          count: 1,
          weight: 1,
          sourceStepId: first.id,
          participantStepId: "join",
        },
      ],
    },
  );
  config.events[2].data = {
    winnerCountMode: "custom",
    winnerCount: 2,
    uniqueWinners: true,
  };
  h.r.enter();
  h.r.start(config, preset);
  while (h.tasks.size) h.next();
  assert.equal(h.r.getSnapshot().status, "blocked");
  assert.equal(
    h.r.getSnapshot().issue.key,
    "debugPanel.issue.participantsEmpty",
  );
});
test("手动单次连送按间隔完成", () => {
  const h = harness();
  const { config, preset } = fixture(["gift"]);
  Object.assign(config.events[0].data, {
    combo: true,
    comboCount: 2,
    comboMode: "sends",
    comboInterval: 30,
  });
  h.r.enter();
  h.r.sendOne(config, config.events[0].id);
  while (h.tasks.size) h.next();
  assert.equal(h.r.getSnapshot().eventCount, 2);
  assert.equal(h.r.getSnapshot().running, false);
});

test("事件构造器的默认配置与实际发出数值一致", () => {
  const h = harness();
  const { config } = fixture(["honor", "guard", "watched", "sc"]);
  h.r.enter();
  for (const e of config.events) {
    const defaults = createDebugEventConfig(e.type, e.name);
    assert.ok(Object.keys(defaults.data).length > 0);
    h.r.sendOne({ ...config, events: [defaults] }, defaults.id);
    const event = h.r.getSnapshot().records.at(-1).events[0];
    if (e.type === "honor")
      assert.equal(event.honor.threshold, defaults.data.honorCount);
    if (e.type === "guard")
      assert.equal(event.guard.count, defaults.data.guardCount);
    if (e.type === "watched")
      assert.equal(event.stats.watched, defaults.data.value);
    if (e.type === "sc")
      assert.equal(event.sc.duration, defaults.data.duration);
  }
});
test("关闭观众覆盖后不沿用隐藏的来源限制", () => {
  const h = harness();
  const { config, preset } = fixture();
  Object.assign(preset.steps[0], {
    overrideViewers: false,
    viewerSourceStepId: "missing",
    viewerGroupId: "missing",
  });
  h.r.enter();
  assert.deepEqual(h.r.start(config, preset), []);
  assert.equal(h.r.getSnapshot().sent, 1);
});
test("暂停批量时拒绝系统单发并保留原发送队列", () => {
  const h = harness();
  const { config, preset } = fixture(["chat", "warning"]);
  preset.steps[0].events = [{ ...preset.steps[0].events[0], count: 2 }];
  h.r.enter();
  h.r.start(config, preset);
  h.r.pause();
  assert.equal(
    h.r.sendOne(config, config.events[1].id)[0].key,
    "debugPanel.issue.alreadyRunning",
  );
  assert.equal(h.r.getSnapshot().status, "paused");
  h.r.resume();
  while (h.tasks.size) h.next();
  assert.equal(h.r.getSnapshot().sent, 2);
});
test("同配置编辑观众后单发使用新观众设置，未编辑时保留身份", () => {
  const h = harness();
  const { config } = fixture();
  h.r.enter();
  h.r.sendOne(config, config.events[0].id);
  const first = h.r.getSnapshot().records.at(-1).user;
  h.r.sendOne(config, config.events[0].id);
  assert.equal(h.r.getSnapshot().records.at(-1).user.uid, first.uid);
  config.groups[0].nameTemplate = "修改后{序号}";
  h.r.sendOne(config, config.events[0].id);
  assert.equal(h.r.getSnapshot().records.at(-1).user.uname, "修改后1");
  config.groups[0].count = 0;
  assert.equal(
    h.r.sendOne(config, config.events[0].id)[0].key,
    "debugPanel.issue.viewersRequired",
  );
});

test("开奖的本步骤观众来源覆盖参与开始前校验", () => {
  const h = harness(),
    { config, preset } = fixture(["lotteryStart", "lotteryAward"]);
  const first = preset.steps[0];
  first.events = [first.events[0]];
  preset.steps.push({
    ...first,
    id: "award-step",
    events: [
      {
        id: "award-row",
        eventId: config.events[1].id,
        count: 1,
        weight: 1,
        sourceStepId: first.id,
        overrides: { winnerSource: "all" },
      },
    ],
  });
  h.r.enter();
  assert.deepEqual(h.r.start(config, preset), []);
  while (h.tasks.size) h.next();
  assert.equal(
    h.r.getSnapshot().records[1].events[0].lottery.winners.length,
    1,
  );
});
test("荣耀和审核来源保留真实命令，审核自动文案随类型变化", () => {
  const h = harness();
  const { config } = fixture(["honor", "audit"]);
  h.r.enter();
  const honor = config.events[0];
  honor.data.honorSource = "history";
  h.r.sendOne(config, honor.id);
  assert.equal(
    h.r.getSnapshot().records.at(-1).events[0].raw.cmd,
    "GUARD_ACHIEVEMENT_ROOM",
  );
  honor.data.honorSource = "monthly";
  h.r.sendOne(config, honor.id);
  assert.equal(
    h.r.getSnapshot().records.at(-1).events[0].raw.cmd,
    "GUARD_FAME_GLORY_EVENT",
  );
  const audit = createDebugEventConfig("audit", "审核");
  audit.data.auditType = "content";
  h.r.sendOne({ ...config, events: [audit] }, audit.id);
  let e = h.r.getSnapshot().records.at(-1).events[0];
  assert.equal(e.raw.cmd, "ROOM_CONTENT_AUDIT_REPORT");
  assert.equal(e.text, "直播间内容审核状态发生变化");
  audit.data.text = "审核提示";
  h.r.sendOne({ ...config, events: [audit] }, audit.id);
  assert.equal(h.r.getSnapshot().records.at(-1).events[0].text, "审核提示");
});
test("红包金额以人民币配置并转换正式瓜子金额", () => {
  const h = harness();
  const { config } = fixture();
  const pocket = createDebugEventConfig("pocketStart", "红包");
  assert.equal(pocket.data.totalPrice, 1);
  pocket.data.totalPrice = 12.5;
  h.r.enter();
  h.r.sendOne({ ...config, events: [pocket] }, pocket.id);
  assert.equal(
    h.r.getSnapshot().records.at(-1).events[0].lottery.totalPrice,
    12500,
  );
});
test("单发按目标观众组和购买前身份选择用户", () => {
  const h = harness();
  const { config } = fixture(["adminAdd", "guard"]);
  for (const e of config.events) e.viewerGroupId = "all";
  const second = structuredClone(config.groups[0]);
  second.id = "second";
  second.count = 1;
  second.nameTemplate = "第二组";
  second.guard = 2;
  config.groups.push(second);
  h.r.enter();
  config.events[0].data.targetGroupId = "second";
  h.r.sendOne(config, config.events[0].id);
  assert.equal(h.r.getSnapshot().records.at(-1).user.uname, "第二组");
  config.events[1].data.previousGuardLevel = 2;
  h.r.sendOne(config, config.events[1].id);
  assert.equal(h.r.getSnapshot().records.at(-1).user.uname, "第二组");
});

for (const [mode, wantNames] of [
  ["activity", ["甲奖", "乙奖", "乙奖"]],
  ["custom", ["甲奖", "乙奖", "乙奖", undefined]],
])
  test("红包中奖按来源奖品数量分配：" + mode, () => {
    const h = harness();
    const { config, preset } = fixture(["pocketStart", "pocketAward"]);
    config.events[0].data.awards = [
      { id: "a", giftId: 1, name: "甲奖", price: 1, min: 1, max: 1, weight: 1 },
      { id: "b", giftId: 2, name: "乙奖", price: 1, min: 2, max: 2, weight: 1 },
    ];
    config.events[1].data = {
      winnerSource: "all",
      winnerCountMode: mode,
      winnerCount: 4,
    };
    const first = preset.steps[0];
    first.events = [first.events[0]];
    preset.steps.push({
      ...first,
      id: "award",
      events: [
        {
          id: "award",
          eventId: config.events[1].id,
          count: 1,
          weight: 1,
          sourceStepId: first.id,
        },
      ],
    });
    h.r.enter();
    assert.deepEqual(h.r.start(config, preset), []);
    while (h.tasks.size) h.next();
    if (mode === "custom") {
      assert.equal(h.r.getSnapshot().status, "blocked");
      assert.equal(
        h.r.getSnapshot().issue.key,
        "debugPanel.issue.prizesInsufficient",
      );
      return;
    }
    const e = h.r.getSnapshot().records.at(-1).events[0];
    assert.deepEqual(
      e.lottery.winners.map((w) => w.awardName),
      wantNames,
    );
    assert.equal(e.lottery.awardName, "甲奖、乙奖");
    assert.equal(e.lottery.awardNum, wantNames.length);
  });
test("同批不同事件仍使用各自观众组", () => {
  const h = harness();
  const { config, preset } = fixture(["chat", "chat"]);
  config.groups[0].count = 1;
  const second = structuredClone(config.groups[0]);
  second.id = "second";
  second.nameTemplate = "第二组";
  config.groups.push(second);
  config.events[1].viewerGroupId = second.id;
  Object.assign(preset.steps[0], {
    mode: "ordered",
    partition: true,
    batchSize: 2,
  });
  h.r.enter();
  assert.deepEqual(h.r.start(config, preset), []);
  while (h.tasks.size) h.next();
  assert.equal(h.r.getSnapshot().records[1].user.uname, "第二组");
  assert.equal(h.r.getSnapshot().status, "completed");
});
test("新观众重复运行的开奖仅抽取本轮报名用户", () => {
  const h = harness();
  const { config, preset } = fixture(["lotteryStart", "chat", "lotteryAward"]);
  config.groups[0].count = 1;
  config.viewerReuse = "new";
  const first = preset.steps[0];
  first.events = [first.events[0]];
  preset.steps.push(
    {
      ...first,
      id: "signup",
      events: [
        { id: "sign", eventId: config.events[1].id, count: 1, weight: 1 },
      ],
    },
    {
      ...first,
      id: "award",
      events: [
        {
          id: "award",
          eventId: config.events[2].id,
          count: 1,
          weight: 1,
          sourceStepId: first.id,
          participantStepId: "signup",
        },
      ],
    },
  );
  preset.repeats = 2;
  h.r.enter();
  assert.deepEqual(h.r.start(config, preset), []);
  while (h.tasks.size) h.next();
  const records = h.r.getSnapshot().records;
  const secondSignup = records.find(
    (r) => r.round === 2 && r.stepId === "signup",
  );
  const secondAward = records.find(
    (r) => r.round === 2 && r.stepId === "award",
  );
  assert.equal(
    secondAward.events[0].lottery.winners[0].uid,
    secondSignup.user.uid,
  );
  assert.notEqual(
    secondAward.events[0].lottery.winners[0].uid,
    records.find((r) => r.round === 1 && r.stepId === "signup").user.uid,
  );
});
test("排除已中奖观众仍跨轮次生效", () => {
  const h = harness();
  const { config, preset } = fixture(["lotteryStart", "chat", "lotteryAward"]);
  config.groups[0].count = 1;
  config.events[2].data.excludePreviousWinners = true;
  const first = preset.steps[0];
  first.events = [first.events[0]];
  preset.steps.push(
    {
      ...first,
      id: "signup",
      events: [
        { id: "sign", eventId: config.events[1].id, count: 1, weight: 1 },
      ],
    },
    {
      ...first,
      id: "award",
      events: [
        {
          id: "award",
          eventId: config.events[2].id,
          count: 1,
          weight: 1,
          sourceStepId: first.id,
          participantStepId: "signup",
        },
      ],
    },
  );
  preset.repeats = 2;
  h.r.enter();
  h.r.start(config, preset);
  while (h.tasks.size) h.next();
  assert.equal(h.r.getSnapshot().round, 2);
  assert.equal(h.r.getSnapshot().status, "blocked");
  assert.equal(
    h.r.getSnapshot().issue.key,
    "debugPanel.issue.participantsEmpty",
  );
});
for (const uniquePerBatch of [false, true])
  test("每批条数不缩小不同观众组的可用人数：" + uniquePerBatch, () => {
    const h = harness();
    const { config, preset } = fixture(["chat", "chat"]);
    config.groups[0].count = 50;
    const second = structuredClone(config.groups[0]);
    second.id = "second";
    second.nameTemplate = "第二组";
    config.groups.push(second);
    config.events[1].viewerGroupId = second.id;
    Object.assign(preset.steps[0], {
      mode: "ordered",
      partition: true,
      batchSize: 2,
      uniquePerBatch,
    });
    h.r.enter();
    assert.deepEqual(h.r.start(config, preset), []);
    while (h.tasks.size) h.next();
    assert.equal(h.r.getSnapshot().status, "completed");
    assert.equal(h.r.getSnapshot().sent, 2);
    assert.equal(h.r.getSnapshot().records[1].user.uname, "第二组");
  });
test("退出重入清空旧运行信息并保留退出时的记录", () => {
  const h = harness();
  const { config, preset } = fixture();
  preset.repeats = 2;
  h.r.enter();
  h.r.start(config, preset);
  while (h.tasks.size) h.next();
  h.r.exit();
  assert.equal(h.r.getSnapshot().records.length, 2);
  h.r.enter();
  const s = h.r.getSnapshot();
  assert.equal(s.records.length, 0);
  assert.equal(s.round, 0);
  assert.equal(s.rounds, 0);
  assert.equal(s.configName, "");
  assert.equal(s.presetName, "");
  assert.equal(s.stepId, undefined);
  assert.equal(s.total, 0);
});

test("duration ordered cycles rows after pause", () => {
  const h = harness(),
    { config, preset } = fixture(["chat", "sc"]);
  Object.assign(preset.steps[0], {
    endMode: "duration",
    mode: "ordered",
    minutes: 0.01,
    interval: 100,
  });
  h.r.enter();
  assert.deepEqual(h.r.start(config, preset), []);
  assert.equal(h.r.getSnapshot().total, null);
  h.next();
  h.r.pause();
  h.advance(1000);
  h.r.resume();
  while (h.tasks.size) h.next();
  assert.deepEqual(
    h.r.getSnapshot().records.map((r) => r.type),
    ["chat", "sc", "chat", "sc", "chat", "sc"],
  );
  assert.equal(h.r.getSnapshot().status, "completed");
});

test("missing audience group is reported at affected row", () => {
  const h = harness(),
    { config, preset } = fixture();
  config.events[0].viewerGroupId = "missing-group";
  h.r.enter();
  const issues = h.r.start(config, preset);
  assert.ok(
    issues.some(
      (i) =>
        i.stepId === preset.steps[0].id && i.eventId === config.events[0].id,
    ),
  );
  assert.equal(h.r.getSnapshot().sent, 0);
});

test("default sending presets complete after selecting platform gifts", async () => {
  const { createDefaultDebugLibrary } =
    await import("../src/debug/debugLibrary.ts");
  const l = createDefaultDebugLibrary();
  const { defaultDebugGift, poolDebugGifts } =
    await import("../src/debug/debugGiftResources.ts");
  l.configs[0].events.find((e) => e.type === "gift").data.gifts = [
    defaultDebugGift([
      { id: 31164, name: "粉丝团灯牌", price: 100, coin_type: "gold" },
    ]),
  ];
  Object.assign(l.configs[0].events.find((e) => e.type === "blindGift").data, {
    blindId: 32251,
    blindName: "心动盲盒",
    blindPrice: 15,
    gifts: poolDebugGifts({
      id: 32251,
      gifts: [{ id: 32132, name: "浪漫城堡", price: 2233, chance: "100%" }],
    }),
  });
  for (const preset of l.presets) {
    const h = harness();
    h.r.enter();
    assert.deepEqual(h.r.start(l.configs[0], preset), []);
    while (h.tasks.size) h.next();
    assert.equal(h.r.getSnapshot().status, "completed", preset.name);
  }
});

 test("连续普通弹幕不复制或扫描完整运行记录", async () => {
  const { createDebugEventFactory } = await import("../src/debug/debugEventFactory.ts");
  const { config } = fixture();
  const records = new Proxy([], { get(target, key) { if (key === "filter") throw new Error("history scan"); return Reflect.get(target, key); } });
  const result = createDebugEventFactory().create(config.events[0], { text: "test" }, undefined, records);
  assert.equal(result.events[0].text, "test");
  const r = createDebugRuntime({ set: () => 1, clear: () => {} });
  r.enter(); r.sendOne(config, config.events[0].id);
  const first = r.getSnapshot().records;
  r.sendOne(config, config.events[0].id);
  assert.equal(r.getSnapshot().records, first);
  assert.equal(first.length, 2);
});
