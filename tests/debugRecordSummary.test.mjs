import test from "node:test";
import assert from "node:assert/strict";
import {
  debugRecordContent,
  filterDebugRecords,
} from "../src/debug/panel/recordSummary.ts";

test("记录摘要按实际送出礼物汇总，不重复累计连击校正及重复报文", () => {
  const a = {
      id: "a",
      gift: {
        name: "小花",
        count: 1,
        blindGiftName: "盲盒",
        blindPriceRmb: 10,
        paymentRmb: 10,
      },
    },
    b = { ...a, id: "b" },
    update = {
      id: "sum",
      isComboUpdate: true,
      gift: { ...a.gift, count: 2, paymentRmb: 20 },
    };
  const record = {
    id: "r",
    eventName: "盲盒连送",
    type: "blindGift",
    data: {},
    events: [a, b, update, a],
  };
  assert.deepEqual(debugRecordContent(record).gifts, [
    { name: "盲盒 → 小花", count: 2, amount: 20 },
  ]);
  assert.equal(
    debugRecordContent({ ...record, events: [update] }).gifts[0].count,
    2,
  );
});
test("记录检索使用实际生成内容，并能按事件类型筛选", () => {
  const sc = {
      id: "sc",
      eventName: "感谢留言",
      type: "sc",
      user: { uname: "观众甲" },
      data: { text: "默认内容" },
      events: [{ id: "one", sc: { message: "实际留言", price: 50 } }],
    },
    chat = {
      id: "c",
      eventName: "聊天",
      type: "chat",
      events: [{ id: "two", text: "晚上好" }],
      data: {},
    };
  assert.equal(debugRecordContent(sc).text, "实际留言");
  assert.equal(debugRecordContent(sc).amount, 50);
  assert.deepEqual(filterDebugRecords([sc, chat], "实际留言", "all"), [sc]);
  assert.deepEqual(filterDebugRecords([sc, chat], "观众甲", "sc"), [sc]);
  assert.deepEqual(filterDebugRecords([sc, chat], "观众甲", "chat"), []);
});
