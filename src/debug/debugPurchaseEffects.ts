import type { GuardLevel } from "../protocol/types.ts";

/** 官方购买动画画面标示的人数档位，使用软件统一身份编号。 */
export const DEBUG_PURCHASE_TIERS = [
  { count: 0, id: 590 },
  { count: 100, id: 5843 },
  { count: 666, id: 5844 },
  { count: 888, id: 5845 },
  { count: 1000, id: 5849 },
  { count: 1314, id: 5850 },
  { count: 2233, id: 5851 },
  { count: 5200, id: 5852 },
  { count: 10000, id: 5853 },
] as const;
export function debugPurchaseEffectId(
  level: GuardLevel,
  count: number,
): number {
  if (level === 2) return 591;
  if (level === 3) return 592;
  return [...DEBUG_PURCHASE_TIERS].reverse().find((t) => count >= t.count)!.id;
}

export function debugManualPurchaseTier(data: {
  guardEffectTier?: number;
  guardEffect?: { roomEffectId?: number };
}) {
  return (
    data.guardEffectTier ??
    DEBUG_PURCHASE_TIERS.find((t) => t.id === data.guardEffect?.roomEffectId)
      ?.count ??
    ([591, 592].includes(data.guardEffect?.roomEffectId ?? 0) ? 0 : undefined)
  );
}
