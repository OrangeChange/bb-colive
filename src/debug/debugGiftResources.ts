import type { GiftConfigItem } from "../protocol/api.ts";
import type { OfficialBlindPool } from "../protocol/officialBlindPool.ts";
import type { DebugEventConfig, DebugGiftOption, DebugTestConfig } from "./debugModel.ts";
export function needsDefaultDebugGift(event: DebugEventConfig): boolean {
  return event.type === "gift" && (!event.data.giftNature || event.data.giftNature === "normal") && !event.data.gifts?.length;
}
export function initializeDefaultDebugGifts(config: DebugTestConfig, catalog: readonly GiftConfigItem[]): DebugTestConfig {
  if (!config.events.some(needsDefaultDebugGift)) return config;
  const gift = defaultDebugGift(catalog);
  if (!gift) return config;
  return { ...config, events: config.events.map(event => needsDefaultDebugGift(event)
    ? { ...event, data: { ...event.data, gifts: [{ ...gift, id: crypto.randomUUID() }] } }
    : event) };
}
export function mergePreparedDebugConfig(current: DebugTestConfig, sent: DebugTestConfig, prepared: DebugTestConfig): DebugTestConfig {
  if (current.id !== sent.id) return current;
  return { ...current, events: current.events.map(event => {
    const before = sent.events.find(e => e.id === event.id), next = prepared.events.find(e => e.id === event.id);
    return before && next && JSON.stringify(event.data) === JSON.stringify(before.data)
      ? { ...event, data: next.data } : event;
  }) };
}
export function defaultDebugGift(
  catalog: readonly GiftConfigItem[],
): DebugGiftOption | undefined {
  const gift = [...catalog]
    .sort((a, b) => a.id - b.id)
    .find(
      (g) =>
        g.name.trim() === "粉丝团灯牌" &&
        g.coin_type === "gold" &&
        g.price !== undefined,
    );
  return gift
    ? {
        id: crypto.randomUUID(),
        giftId: gift.id,
        name: gift.name,
        price: gift.price! / 1000,
        icon: gift.img_basic,
        resources: { icon: gift.img_basic, webp: gift.webp, gif: gift.gif },
        min: 1,
        max: 1,
        weight: 100,
        custom: false,
      }
    : undefined;
}
export function poolDebugGifts(
  pool: OfficialBlindPool,
): DebugGiftOption[] | undefined {
  if (
    !pool.gifts.length ||
    pool.gifts.some(
      (g) => g.price === null || !/^\d+(?:\.\d+)?%$/.test(g.chance),
    )
  )
    return undefined;
  return pool.gifts.map((g) => ({
    id: crypto.randomUUID(),
    giftId: g.id,
    name: g.name,
    price: g.price!,
    icon: g.image,
    resources: { icon: g.image },
    min: 1,
    max: 1,
    weight: Number(g.chance.slice(0, -1)),
    custom: false,
  }));
}
export function matchDebugPoolGifts(
  gifts: DebugGiftOption[],
  pool: OfficialBlindPool,
): DebugGiftOption[] | undefined {
  if (
    !gifts.length ||
    gifts.some(
      (g) => !pool.gifts.some((p) => p.id === g.giftId && p.price !== null),
    )
  )
    return undefined;
  return gifts.map((g) => {
    const p = pool.gifts.find((p) => p.id === g.giftId)!;
    return {
      ...g,
      name: p.name,
      price: p.price!,
      icon: p.image,
      resources: { icon: p.image },
      custom: false,
    };
  });
}

/** 心动盲盒使用平台目录中对应的正式条目。 */
export function repairDebugBlindSelection(
  data: import("./debugModel.ts").DebugEventData,
  catalog: readonly GiftConfigItem[],
) {
  if (data.blindId !== 31036 || data.blindName !== "心动盲盒") return undefined;
  const candidates = catalog.filter(
    (g) =>
      g.id === 32251 &&
      g.name === "心动盲盒" &&
      (g.gift_type === 6 || g.gift_attrs?.includes(6)),
  );
  if (candidates.length !== 1 || candidates[0].price === undefined)
    return undefined;
  return {
    blindId: candidates[0].id,
    blindName: candidates[0].name,
    blindPrice: candidates[0].price / 1000,
    gifts: [],
  } as import("./debugModel.ts").DebugEventData;
}
import type { DebugGiftOption as PlatformGift } from "./debugModel.ts";
export function repairDebugPlatformGifts(
  gifts: PlatformGift[],
  catalog: readonly GiftConfigItem[],
  nature: "normal" | "free",
): PlatformGift[] | undefined {
  if (!gifts.length) {
    const gift = nature === "normal" ? defaultDebugGift(catalog) : undefined;
    return gift ? [gift] : nature === "free" ? [] : undefined;
  }
  const result: PlatformGift[] = [];
  for (const saved of gifts) {
    let id = saved.giftId;
    if (["debug-default-gift", "latiao"].includes(saved.id) && id === 1) {
      if (nature === "normal" && saved.name === "辣条" && saved.price === 0.1) {
        const light = defaultDebugGift(catalog);
        if (!light) return undefined;
        id = light.giftId;
      }
      if (nature === "free" && saved.name === "小心心" && saved.price === 0) {
        const heart = catalog.find(
          (g) =>
            g.id === 30607 && g.name === "小心心" && g.coin_type === "silver",
        );
        if (!heart) return undefined;
        id = heart.id;
      }
    }
    const actual = catalog.find((g) => g.id === id);
    if (
      !actual ||
      actual.gift_type === 6 ||
      actual.gift_attrs?.includes(6) ||
      (nature === "free") !== (actual.coin_type === "silver") ||
      (nature === "normal" && actual.price === undefined)
    )
      return undefined;
    result.push({
      ...saved,
      giftId: actual.id,
      name: actual.name,
      price: nature === "free" ? 0 : actual.price! / 1000,
      icon: actual.img_basic,
      resources: {
        icon: actual.img_basic,
        webp: actual.webp,
        gif: actual.gif,
        effect: actual.effect,
        effectId: actual.effect_id,
        hasImagedGift: actual.has_imaged_gift,
      },
      custom: false,
    });
  }
  return result;
}
