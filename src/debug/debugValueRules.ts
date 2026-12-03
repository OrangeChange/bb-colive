import type { DebugEventData } from "./debugModel.ts";
import { debugEditorFieldVisible } from "./debugCatalog.ts";

export function debugRuleActive(field: string, data: DebugEventData) {
  if (field === "scPrice" && data.scAmounts) return false;
  if (["comboCount", "comboInterval"].includes(field) && !data.combo)
    return false;
  if (field === "guardLevel" && data.guardMode === "weighted") return false;
  if (
    ["roomTitle", "parentArea", "area"].includes(field) &&
    data.roomVariants?.length
  )
    return false;
  return debugEditorFieldVisible(field as keyof DebugEventData, data);
}

/** 候选顺序按配置和字段分别保存；未设置规则的旧配置保留原值。 */
export function resolveDebugValues(
  data: DebugEventData,
  identity: string,
  cursors: Map<string, number>,
  random: () => number,
): DebugEventData {
  const output = { ...data } as Record<string, unknown>;
  for (const [field, rule] of Object.entries(data.rules ?? {})) {
    if (!debugRuleActive(field, data)) continue;
    if (rule.mode === "range") {
      const min = rule.min ?? 0,
        max = rule.max ?? min;
      const scale = [
        "scPrice",
        "totalPrice",
        "guardPrice",
        "blindPrice",
      ].includes(field)
        ? 100
        : 1;
      const low = Math.round(min * scale),
        high = Math.round(max * scale);
      output[field] = (low + Math.floor(random() * (high - low + 1))) / scale;
    } else if (rule.mode === "candidates") {
      const options = (rule.values ?? []).filter((v) => v.weight > 0);
      if (!options.length) continue;
      const key = `${identity}:${field}`,
        index = cursors.get(key) ?? 0;
      cursors.set(key, index + 1);
      if (rule.order === "sequential")
        output[field] = options[index % options.length].value;
      else {
        let remaining = random() * options.reduce((n, v) => n + v.weight, 0);
        output[field] = (options.find((v) => (remaining -= v.weight) < 0) ??
          options[options.length - 1])!.value;
      }
    }
  }
  if (data.scAmounts?.length) {
    const options = data.scAmounts.filter((x) => x.weight > 0);
    if (options.length) {
      const key = `${identity}:scAmounts`,
        index = cursors.get(key) ?? 0;
      cursors.set(key, index + 1);
      let remaining = random() * options.reduce((n, x) => n + x.weight, 0);
      const item =
        data.scAmountOrder === "sequential"
          ? options[index % options.length]
          : (options.find((x) => (remaining -= x.weight) < 0) ??
            options[options.length - 1]);
      const low = Math.round(item.min * 100),
        high = Math.round(item.max * 100);
      output.scPrice =
        item.kind === "fixed"
          ? item.min
          : (low + Math.floor(random() * (high - low + 1))) / 100;
    }
  }
  return output as DebugEventData;
}

export const scDurationForAmount = (amount: number) =>
  amount < 50
    ? 60
    : amount < 100
      ? 120
      : amount < 500
        ? 300
        : amount < 1000
          ? 1800
          : amount < 2000
            ? 3600
            : 7200;

export function debugScAmountOptions(
  data: DebugEventData,
): NonNullable<DebugEventData["scAmounts"]> {
  if (data.scAmounts) return data.scAmounts;
  const rule = data.rules?.scPrice;
  if (rule?.mode === "candidates")
    return (rule.values ?? []).map((x, i) => ({
      id: `legacy-sc-${i}`,
      kind: "fixed",
      min: Number(x.value),
      max: Number(x.value),
      weight: x.weight,
    }));
  const min =
    rule?.mode === "range"
      ? (rule.min ?? data.scPrice ?? 30)
      : (data.scPrice ?? 30);
  return [
    {
      id: "legacy-sc-0",
      kind: rule?.mode === "range" ? "range" : "fixed",
      min,
      max: rule?.mode === "range" ? (rule.max ?? min) : min,
      weight: 100,
    },
  ];
}
