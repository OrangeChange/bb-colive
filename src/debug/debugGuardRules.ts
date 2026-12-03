import type { DebugEventData } from "./debugModel.ts";
import type { DanmakuUser, GuardAction } from "../protocol/types.ts";

export function debugGuardChoices(data: DebugEventData, user: DanmakuUser) {
  const options = (
    field: "guardAction" | "guardLevel",
    fallback: string | number,
  ) =>
    data.rules?.[field]?.mode === "candidates"
      ? (data.rules[field].values?.filter((x) => x.weight > 0) ?? [])
      : [{ value: data[field] ?? fallback, weight: 100 }];
  const levels =
    data.guardMode === "weighted"
      ? [1, 2, 3]
          .map((value) => ({ value, weight: data.guardWeights?.[value] ?? 0 }))
          .filter((x) => x.weight > 0)
      : options("guardLevel", 3);
  return options("guardAction", "开通")
    .flatMap((a) =>
      levels.map((l) => ({
        action: String(a.value) as GuardAction,
        level: Number(l.value) as 1 | 2 | 3,
        weight: a.weight * l.weight,
      })),
    )
    .filter((x) =>
      x.action === "开通"
        ? user.guardLevel === 0
        : x.action === "续费"
          ? x.level === user.guardLevel
          : x.action === "升级"
            ? user.guardLevel > 0 && x.level > user.guardLevel
            : user.guardLevel > 0 && x.level < user.guardLevel,
    );
}
