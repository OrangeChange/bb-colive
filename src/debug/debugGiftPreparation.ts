import type { DebugTestConfig, DebugIssue } from "./debugModel.ts";
import type { GiftConfigItem } from "../protocol/api.ts";
import type { OfficialBlindPool } from "../protocol/officialBlindPool.ts";
import {
  repairDebugPlatformGifts,
  matchDebugPoolGifts,
  repairDebugBlindSelection,
  poolDebugGifts,
} from "./debugGiftResources.ts";
export async function prepareDebugGiftResources(
  config: DebugTestConfig,
  ids: readonly string[],
  resources: {
    catalog: () => Promise<readonly GiftConfigItem[]>;
    pool: (id: number) => Promise<OfficialBlindPool>;
  },
) {
  const next = structuredClone(config);
  const issues: DebugIssue[] = [];
  for (const e of next.events.filter(
    (e) =>
      ids.includes(e.id) && ["gift", "freeGift", "blindGift"].includes(e.type),
  )) {
    let d = e.data;
    const blind =
      d.giftNature === "blind" || (e.type === "blindGift" && !d.giftNature);
    if (blind) {
      if (!d.blindId) {
        issues.push({ key: "debugPanel.issue.blindSelectionRequired", eventId: e.id });
        continue;
      }
      try {
        const catalog = await resources.catalog();
        const correction = repairDebugBlindSelection(d, catalog);
        if (correction) d = { ...d, ...correction };
        const pool = await resources.pool(d.blindId!);
        if (correction) d = { ...d, gifts: poolDebugGifts(pool) ?? [] };
        const gifts = matchDebugPoolGifts(d.gifts ?? [], pool);
        if (pool.id !== d.blindId || pool.price === null || !gifts) {
          issues.push({ key: "debugPanel.poolMismatch", eventId: e.id });
          continue;
        }
        if (
          ["blindId", "blindPrice", "blindName"].some(
            (field) => d.rules?.[field] && d.rules[field].mode !== "fixed",
          )
        ) {
          issues.push({ key: "debugPanel.poolMismatch", eventId: e.id });
          continue;
        }
        const rules = { ...d.rules };
        delete rules.blindId;
        delete rules.blindPrice;
        delete rules.blindName;
        e.data = {
          ...d,
          rules,
          blindName: pool.name,
          blindPrice: pool.price,
          blindResources: (() => {
            const box = catalog.find((g) => g.id === d.blindId);
            return box
              ? { icon: box.img_basic, webp: box.webp, gif: box.gif }
              : undefined;
          })(),
          gifts: gifts.map((g) => {
            const item = catalog.find((item) => item.id === g.giftId);
            return item
              ? {
                  ...g,
                  resources: {
                    ...g.resources,
                    webp: item.webp,
                    gif: item.gif,
                    effect: item.effect,
                    effectId: item.effect_id,
                    hasImagedGift: item.has_imaged_gift,
                  },
                }
              : g;
          }),
        };
      } catch {
        issues.push({ key: "debugPanel.poolFailed", eventId: e.id });
      }
    } else {
      try {
        const nature =
          d.giftNature === "free" || (!d.giftNature && e.type === "freeGift")
            ? "free"
            : "normal";
        const gifts = repairDebugPlatformGifts(
          d.gifts ?? [],
          await resources.catalog(),
          nature,
        );
        if (!gifts)
          issues.push({ key: "debugPanel.giftMismatch", eventId: e.id });
        else e.data = { ...d, gifts };
      } catch {
        issues.push({ key: "debugPanel.giftCatalogFailed", eventId: e.id });
      }
    }
  }
  return { config: next, issues };
}
