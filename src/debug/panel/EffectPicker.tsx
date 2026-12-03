import {
  debugPurchaseEffectId,
  debugManualPurchaseTier,
  DEBUG_PURCHASE_TIERS,
} from "../debugPurchaseEffects";
import { useEffect, useState } from "react";
import { Button } from "../../components/shadcn/button";
import { getGiftEffectConfig, getRoomInfo } from "../../protocol/api";
import {
  parseGuardEffectResources,
  type GiftEffectResource,
} from "../../protocol/giftEffects";
import { GUARD_HONOR_TIERS } from "../../protocol/guardHonor";
import { Pick, Toggle, t } from "./controls";
import type { DebugEventData } from "../debugModel";
export function EffectPicker({
  data,
  onChange,
  roomId,
  cookie,
  honor = false,
  currentGuardCount,
}: {
  data: DebugEventData;
  onChange: (v: Partial<DebugEventData>) => void;
  roomId: number;
  cookie?: string;
  honor?: boolean;
  currentGuardCount?: number;
}) {
  const [items, setItems] = useState<GiftEffectResource[]>([]),
    [count, setCount] = useState<number>(),
    [status, setStatus] = useState<"loading" | "failed" | "ready">("loading"),
    [retry, setRetry] = useState(0);
  const mode = honor
    ? data.honorLinked !== false
      ? "auto"
      : "none"
    : (data.guardEffectMode ?? (data.guardEffect ? "manual" : "auto"));
  useEffect(() => {
    let active = true;
    if (!roomId) return;
    setStatus("loading");
    setCount(undefined);
    setItems([]);
    Promise.all([
      getRoomInfo(roomId, cookie),
      getGiftEffectConfig(roomId, cookie),
    ]).then(
      ([info, resources]) => {
        if (!active) return;
        setCount(info.guard_info?.count);
        setItems(parseGuardEffectResources(resources));
        setStatus("ready");
      },
      () => {
        if (active) setStatus("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [roomId, cookie, retry]);
  const effectiveCount = currentGuardCount ?? count;
  const tier = [...GUARD_HONOR_TIERS]
    .reverse()
    .find((t) => t.count <= (effectiveCount ?? 0));
  const manualTier = debugManualPurchaseTier(data);
  const purchaseId = debugPurchaseEffectId(
    data.guardLevel ?? 3,
    mode === "manual" ? (manualTier ?? 0) : (effectiveCount ?? 0),
  );

  return (
    <div className="debug-effect-picker">
      {!honor && (
        <Pick
          label={t("officialEffect")}
          value={mode}
          options={["auto", "manual", "none"].map((value) => ({
            value,
            label: t("effectMode." + value),
          }))}
          onChange={(v) =>
            onChange({
              guardEffectMode: v as "auto" | "manual" | "none",
              ...(v === "manual" && !data.guardEffect
                ? { guardEffectTier: data.guardEffectTier ?? 0 }
                : {}),
              ...(v !== "manual" ? { guardEffect: undefined } : {}),
            })
          }
        />
      )}
      {mode !== "none" &&
        (!roomId ? (
          <p role="status">{t("guardSourceMissing")}</p>
        ) : status === "failed" ? (
          <p role="alert">{t("guardSourceFailed")}</p>
        ) : status === "loading" ? (
          <p role="status">{t("effectsLoading")}</p>
        ) : (
          <>
            <p>{t("guardSourceCount", { count: effectiveCount ?? 0 })}</p>
            {(mode === "auto" || mode === "manual") && (
              <p>
                {honor
                  ? tier && items.some((r) => r.id === tier.effectId)
                    ? t("honorEffectReady", { count: tier.count })
                    : t("honorEffectNone")
                  : effectiveCount !== undefined &&
                      items.some((r) => r.id === purchaseId)
                    ? t("purchaseMatchingReady")
                    : t("purchaseEffectUnavailable")}
              </p>
            )}
          </>
        ))}
      {mode !== "none" && (
        <Button
          variant="outline"
          disabled={status === "loading" && !!roomId}
          onClick={() => setRetry((v) => v + 1)}
        >
          {t("retry")}
        </Button>
      )}
      {mode === "manual" && (
        <Pick
          label={t("purchaseTier")}
          value={manualTier === undefined ? "" : String(manualTier)}
          options={DEBUG_PURCHASE_TIERS.map((tier) => ({
            value: String(tier.count),
            label:
              tier.count === 0
                ? t("ordinaryPurchaseTier")
                : t("purchaseCountTier", { count: tier.count }),
          }))}
          onChange={(value) => onChange({ guardEffectTier: Number(value) })}
        />
      )}
      {mode === "manual" && data.guardEffect && <div className="debug-inline">
        <Toggle label={t("effectBlocked")} value={data.guardEffect.blocked ?? false} onChange={blocked=>onChange({guardEffect:{...data.guardEffect,blocked}})}/>
        <Toggle label={t("effectSelf")} value={data.guardEffect.isSelf ?? false} onChange={isSelf=>onChange({guardEffect:{...data.guardEffect,isSelf}})}/>
      </div>}
      {mode === "manual" && manualTier === undefined && (
        <p role="alert">{t("choosePurchaseTier")}</p>
      )}
    </div>
  );
}
