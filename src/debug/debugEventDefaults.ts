import { getDebugContentTemplate } from "./debugContent.ts";
import type { DebugEventKind, DebugEventData } from "./debugModel.ts";
import { debugManualPurchaseTier } from "./debugPurchaseEffects.ts";
import { debugSystemPreset } from "./debugSystemPresets.ts";
export function completeDebugEventData(
  type: DebugEventKind,
  data: DebugEventData,
): DebugEventData {
  if (data.contentMode === "compose" && data.contentTemplate === undefined)
    return { ...data, contentTemplate: getDebugContentTemplate(data) };
  const preset = debugSystemPreset(type);
  const hasReasons =
    data.rules?.reason?.mode === "candidates" &&
    data.rules.reason.values?.some(
      (x) => x.weight > 0 && String(x.value).trim(),
    );
  if (preset && !data.reason?.trim() && !hasReasons) {
    const custom =
      data.text?.trim() &&
      !["直播间被超管警告", "直播间被超管切断", "直播间被封禁"].includes(
        data.text.trim(),
      );
    return { ...data, reason: custom ? data.text : preset };
  }
  if (
    type === "guard" &&
    data.guardEffect &&
    data.guardEffectTier === undefined &&
    (!data.guardEffectMode || data.guardEffectMode === "manual")
  ) {
    const tier = debugManualPurchaseTier(data);
    if (tier !== undefined)
      return { ...data, guardEffectMode: "manual", guardEffectTier: tier };
  }
  if (
    type === "mixedText" &&
    data.mixedText === "你好 [表情]" &&
    !data.media?.length
  )
    return { ...data, mixedText: "" };
  return data;
}
