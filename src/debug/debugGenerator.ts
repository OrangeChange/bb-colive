import type { DanmakuEvent, GuardLevel } from "../protocol/types.ts";
import { DEBUG_ROOM_ID } from "./debugRoom.ts";
export type DebugEventType = "danmu" | "gift" | "sc" | "guard" | "entry";
export interface DebugRules {
  viewers: number;
  rate: number;
  limit: number;
  types: DebugEventType[];
  messages: string[];
  guardPercent: number;
  medalPercent: number;
  combo: number;
  gift: {
    id: number;
    name: string;
    price: number;
    count: number;
    icon?: string;
  };
  scPrice: number;
}
export const defaultDebugRules: DebugRules = {
  viewers: 20,
  rate: 2,
  limit: 100,
  types: ["danmu", "gift", "sc", "guard", "entry"],
  messages: ["你好", "点歌 测试歌曲", "报名", "1", "2"],
  guardPercent: 20,
  medalPercent: 60,
  combo: 1,
  gift: { id: 1, name: "辣条", price: 100, count: 1 },
  scPrice: 30,
};
export function createDebugGenerator(random = Math.random, now = Date.now) {
  let sequence = 0,
    giftSequence = 0;
  let comboUser: DanmakuEvent["user"];
  const purchasedGuards = new Map<string, GuardLevel>();
  const epoch = crypto.randomUUID();
  return (rules: DebugRules): DanmakuEvent => {
    const choose = <T>(rows: T[]) =>
      rows[Math.min(rows.length - 1, Math.floor(random() * rows.length))];
    const index = Math.floor(random() * Math.max(1, rules.viewers));
    const uid = String(8_000_000_000_000 + index);
    const level =
      purchasedGuards.get(uid) ??
      (((index * 37) % 100 < rules.guardPercent
        ? (index % 3) + 1
        : 0) as GuardLevel);
    const user = {
      uid,
      uname: `测试观众 ${index + 1}`,
      guardLevel: level,
      phoneVerified: true,
      ...((index * 37) % 100 < rules.medalPercent
        ? {
            medal: {
              name: "测试",
              level: (index % 30) + 1,
              anchorRoomId: DEBUG_ROOM_ID,
              isCurrentRoom: true,
              isLighted: true,
            },
          }
        : {}),
    };
    const type = choose(rules.types.length ? rules.types : ["danmu"]);
    const ts = now();
    const id = `debug-${epoch}-${++sequence}`;
    const base: DanmakuEvent = {
      id,
      dedupe: id,
      roomId: DEBUG_ROOM_ID,
      ts,
      user,
      msgType: 0,
    };
    if (type === "gift") {
      const g = rules.gift,
        count = Math.max(1, g.count);
      const group = Math.floor(giftSequence / rules.combo);
      if (giftSequence++ % rules.combo === 0) comboUser = user;
      return {
        ...base,
        user: {
          ...(comboUser ?? user),
          guardLevel:
            purchasedGuards.get((comboUser ?? user).uid) ??
            (comboUser ?? user).guardLevel,
        },
        msgType: 1,
        comboId: rules.combo > 1 ? `debug-combo-${epoch}-${group}` : undefined,
        gift: {
          ...g,
          count,
          coinType: g.price > 0 ? "gold" : "silver",
          total: g.price * count,
          priceRmb: g.price / 1000,
          totalRmb: (g.price * count) / 1000,
          paymentRmb: (g.price * count) / 1000,
        },
      };
    }
    if (type === "sc")
      return {
        ...base,
        msgType: 2,
        sc: {
          price: rules.scPrice,
          message: choose(rules.messages) || "测试留言",
          duration: 60,
        },
      };
    if (type === "guard") {
      const purchaseLevel = level || 1;
      purchasedGuards.set(uid, purchaseLevel);
      return {
        ...base,
        msgType: 3,
        user: { ...user, guardLevel: purchaseLevel },
        guard: {
          level: purchaseLevel,
          count: 1,
          unit: "月",
          price: [0, 198, 1998, 19998][purchaseLevel] * 1000,
          priceRmb: [0, 198, 1998, 19998][purchaseLevel],
        },
      };
    }
    if (type === "entry")
      return {
        ...base,
        msgType: 10,
        interactKind: "entry",
        text: "进入直播间",
      };
    return { ...base, text: choose(rules.messages) || "测试弹幕" };
  };
}
