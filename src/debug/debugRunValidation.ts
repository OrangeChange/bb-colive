import { debugContentTemplateProblem } from "./debugContent.ts";
import { debugManualPurchaseTier } from "./debugPurchaseEffects.ts";
import type {
  DebugTestConfig,
  DebugSendingPreset,
  DebugIssue,
  DebugEventConfig,
} from "./debugModel.ts";
import { debugEventDefaults, getDebugStepEndMode } from "./debugModel.ts";
import { uiText, type UiMessageKey } from "../i18n/index.ts";
import { debugRuleActive } from "./debugValueRules.ts";
export const debugIssue = (
  name: string,
  params?: Record<string, string | number>,
): DebugIssue => ({ key: `debugPanel.issue.${name}`, params });
export const debugNeedsViewer = (type: DebugEventConfig["type"]) =>
  [
    "chat",
    "emoticon",
    "mixedText",
    "reply",
    "entry",
    "follow",
    "specialFollow",
    "mutualFollow",
    "share",
    "like",
    "freeGift",
    "gift",
    "blindGift",
    "sc",
    "guard",
    "pocketStart",
    "block",
    "adminAdd",
    "adminRemove",
  ].includes(type);
export function validateDebugEvent(e: DebugEventConfig): DebugIssue[] {
  const d = { ...debugEventDefaults(e.type), ...e.data };
  if ((d.giftNature === "blind" || e.type === "blindGift") && !d.blindId)
    return [debugIssue("blindSelectionRequired")];
  if (
    ["warning", "cutOff", "lock"].includes(e.type) &&
    !(
      d.rules?.reason?.mode === "candidates" &&
      d.rules.reason.values?.some((v) => v.weight > 0 && String(v.value).trim())
    ) &&
    !(
      d.reason?.trim() ||
      (d.text?.trim() &&
        !["直播间被超管警告", "直播间被超管切断", "直播间被封禁"].includes(
          d.text.trim(),
        ))
    )
  )
    return [debugIssue("reasonRequired")];
  if (
    e.type === "sc" &&
    d.scAmounts &&
    (!d.scAmounts.length ||
      !d.scAmounts.some((x) => x.weight > 0) ||
      d.scAmounts.some(
        (x) =>
          !Number.isFinite(x.min) ||
          !Number.isFinite(x.max) ||
          x.min <= 0 ||
          (x.kind === "range" && x.max < x.min) ||
          !Number.isFinite(x.weight) ||
          x.weight < 0,
      ))
  )
    return [{ key: "debugPanel.invalidScAmounts" }];
  if (
    e.type === "guard" &&
    d.guardEffectMode === "manual" &&
    debugManualPurchaseTier(d) === undefined
  )
    return [{ key: "debugPanel.choosePurchaseTier" }];
  for (const [field, rule] of Object.entries(d.rules ?? {})) {
    if (!debugRuleActive(field, d)) continue;
    const label = uiText(("debugPanel.fields." + field) as UiMessageKey);
    const positive = [
      "scPrice",
      "duration",
      "guardCount",
      "boxes",
      "comboCount",
      "deleteCount",
      "winnerCount",
      "awardCount",
      "targetCount",
    ].includes(field);
    const fractional = [
      "scPrice",
      "guardPrice",
      "totalPrice",
      "blindPrice",
    ].includes(field);
    const valid = (value: unknown) =>
      typeof value !== "number" ||
      (Number.isFinite(value) &&
        (positive ? value > 0 : value >= 0) &&
        (fractional || Number.isInteger(value)) &&
        (field !== "deletePercent" || (value > 0 && value <= 100)));
    if (
      rule.mode === "range" &&
      (!Number.isFinite(rule.min) ||
        !Number.isFinite(rule.max) ||
        (rule.min ?? 0) > (rule.max ?? 0) ||
        !valid(rule.min) ||
        !valid(rule.max))
    )
      return [debugIssue("invalidRule", { field: label })];
    if (
      rule.mode === "candidates" &&
      (!rule.values?.length ||
        !rule.values.some((x) => x.weight > 0) ||
        rule.values.some(
          (x) =>
            x.weight < 0 ||
            !valid(x.value) ||
            (typeof x.value === "string" && !x.value.trim()),
        ))
    )
      return [debugIssue("invalidRule", { field: label })];
  }
  if (
    (e.type === "scDelete" || e.type === "recall") &&
    (d.deleteMode === "percent"
      ? (d.deletePercent ?? 100) <= 0 || (d.deletePercent ?? 100) > 100
      : (d.deleteCount ?? 1) < 1)
  )
    return [debugIssue("invalidCount")];
  if (
    e.type === "guard" &&
    (d.guardMode === "weighted"
      ? !d.guardWeights?.slice(1).some((w) => w > 0)
      : d.guardLevel === 0)
  )
    return [debugIssue("guardRequired")];
  if (
    ["gift", "blindGift", "freeGift"].includes(e.type) &&
    (!d.gifts?.length ||
      d.gifts.some((g) => g.min < 1 || g.max < g.min || g.price < 0) ||
      !d.gifts.some((g) => g.weight > 0))
  )
    return [debugIssue("giftRequired")];
  if (
    (d.giftNature === "blind" || (e.type === "blindGift" && !d.giftNature)) &&
    (!d.blindName?.trim() ||
      !d.blindId ||
      (d.blindPrice ?? -1) < 0 ||
      (d.boxes ?? 1) < 1)
  )
    return [debugIssue("blindRequired")];
  if (e.type === "emoticon" && !d.media?.length)
    return [debugIssue("mediaRequired")];
  if (d.contentMode === "compose") {
    const problem = debugContentTemplateProblem(d);
    if (problem) return [problem];
  }
  if (d.contentMode === "sets" && (!d.contentSets?.length || !d.contentSets.some((set) => set.weight > 0) || d.contentSets.some((set) => set.weight > 0 && !set.messages.some((text) => text.trim()))))
    return [debugIssue("contentRequired")];
  if (d.scPrice !== undefined && d.scPrice <= 0)
    return [debugIssue("positiveAmount")];
  if (
    d.combo &&
    ((d.comboCount ?? 1) < 1 ||
      !Number.isInteger(d.comboCount ?? 1) ||
      (d.comboInterval ?? 200) < 0)
  )
    return [debugIssue("invalidTiming")];
  if (
    ["lotteryStart", "pocketStart"].includes(e.type) &&
    (d.elapsedSeconds ?? 0) > (d.duration ?? 60)
  )
    return [debugIssue("invalidTiming")];
  if (d.sourceEventId === e.id) return [debugIssue("sourceRequired")];
  return [];
}
export function validateDebugRun(
  config: DebugTestConfig,
  preset: DebugSendingPreset,
): DebugIssue[] {
  const issues: DebugIssue[] = [];
  for (const requirement of preset.requirements)
    if (
      preset.steps.some((s) =>
        s.events.some((r) => r.eventId === requirement.eventId),
      ) &&
      !config.events.some(
        (e) => e.id === requirement.eventId && e.type === requirement.type,
      )
    )
      issues.push({
        ...debugIssue("eventMissing"),
        eventId: requirement.eventId,
      });
  const usedEvents = config.events.filter((e) =>
    preset.steps.some((s) => s.events.some((r) => r.eventId === e.id)),
  );
  if (
    usedEvents.some((e) => debugNeedsViewer(e.type)) &&
    (!config.groups.length ||
      config.groups.every((g) =>
        config.audienceMode === "counts" ? g.count <= 0 : g.weight <= 0,
      ))
  )
    issues.push(debugIssue("viewersRequired"));
  if (
    config.groups.some(
      (g) =>
        !Number.isInteger(g.count) ||
        g.count < 0 ||
        g.weight < 0 ||
        [
          g.adminPercent,
          g.medalPercent,
          g.lightPercent,
          g.currentMedalPercent,
        ].some((n) => n < 0 || n > 100) ||
        [g.glory, g.userLevel, g.medalLevel].some((r) =>
          r.mode === "fixed"
            ? r.value < 0
            : r.mode === "range"
              ? r.min < 0 || r.max < r.min
              : !r.weights.some((w) => w.weight > 0) ||
                r.weights.some((w) => w.value < 0 || w.weight < 0),
        ) ||
        (g.guardMode === "weighted" && !g.guardWeights.some((w) => w > 0)),
    )
  )
    issues.push(debugIssue("audienceInvalid"));
  if (
    !preset.steps.length ||
    !Number.isInteger(preset.repeats) ||
    preset.repeats < 1
  )
    issues.push(debugIssue("stepsRequired"));
  for (const [index, s] of preset.steps.entries()) {
    if (s.kind === "wait") {
      if (s.waitSeconds < 0)
        issues.push({ ...debugIssue("invalidTiming"), stepId: s.id });
      continue;
    }
    if (!s.events.length)
      issues.push({ ...debugIssue("eventsRequired"), stepId: s.id });
    if (
      getDebugStepEndMode(s) === "duration" &&
      !s.events.some((e) => (s.mode === "ordered" ? e.count > 0 : e.weight > 0))
    )
      issues.push({ ...debugIssue("eventsRequired"), stepId: s.id });
    if (
      s.partition &&
      (!Number.isInteger(s.batchSize) || s.batchSize < 1 || s.batchGap < 0)
    )
      issues.push({ ...debugIssue("invalidTiming"), stepId: s.id });
    const totalViewers =
      config.audienceMode === "counts"
        ? config.groups.reduce((n, g) => n + g.count, 0)
        : config.viewerCount;
    const group = config.groups.find((g) => g.id === s.viewerGroupId);
    const maximum =
      s.viewerGroupId === "all"
        ? totalViewers
        : group
          ? config.audienceMode === "counts"
            ? group.count
            : totalViewers
          : s.viewerGroupId === "guards"
            ? totalViewers
            : 0;
    if (
      s.overrideViewers &&
      s.events.some((row) =>
        debugNeedsViewer(
          config.events.find((e) => e.id === row.eventId)?.type ?? "warning",
        ),
      ) &&
      (s.viewerCount < 1 || s.viewerCount > maximum)
    )
      issues.push({
        ...debugIssue("viewersInsufficient", {
          needed: s.viewerCount,
          available: maximum,
        }),
        stepId: s.id,
      });
    if (
      s.interval < 0 ||
      (s.gapMode === "random" &&
        (s.randomMin < 0 ||
          s.randomMax < s.randomMin ||
          (getDebugStepEndMode(s) === "duration" && s.randomMax <= 0))) ||
      (getDebugStepEndMode(s) === "duration" &&
        (s.minutes <= 0 || (s.interval <= 0 && s.gapMode === "fixed")))
    )
      issues.push({ ...debugIssue("invalidTiming"), stepId: s.id });
    for (const row of s.events) {
      const e = config.events.find((e) => e.id === row.eventId);
      if (!e || !e.enabled) {
        issues.push({
          ...debugIssue("eventMissing"),
          stepId: s.id,
          eventId: row.eventId,
        });
        continue;
      }
      const groupExists = (id: string | undefined) =>
        !id ||
        id === "all" ||
        id === "guards" ||
        config.groups.some((g) => g.id === id);
      const data = { ...e.data, ...row.overrides };
      if (
        (debugNeedsViewer(e.type) &&
          !groupExists(s.overrideViewers ? s.viewerGroupId : e.viewerGroupId)) ||
        !groupExists(data.targetGroupId) ||
        !groupExists(data.replyGroupId)
      )
        issues.push({
          ...debugIssue("viewersRequired"),
          stepId: s.id,
          eventId: e.id,
        });
      issues.push(
        ...validateDebugEvent({
          ...e,
          data: { ...e.data, ...row.overrides },
        }).map((i) => ({ ...i, stepId: s.id, eventId: e.id })),
      );
      if (
        (getDebugStepEndMode(s) === "count" || s.mode === "ordered") &&
        (!Number.isInteger(row.count) || row.count < 0)
      )
        issues.push({
          ...debugIssue("invalidCount"),
          stepId: s.id,
          eventId: e.id,
        });
      for (const ref of [
        row.sourceStepId,
        row.participantStepId,
        s.overrideViewers ? s.viewerSourceStepId : undefined,
      ].filter(Boolean))
        if (
          !preset.steps
            .slice(0, index)
            .some((x) => x.id === ref && x.kind === "send")
        )
          issues.push({
            ...debugIssue("sourceRequired"),
            stepId: s.id,
            eventId: e.id,
          });
      if (
        ["recall", "scDelete", "lotteryAward", "pocketAward"].includes(
          e.type,
        ) &&
        !row.sourceStepId &&
        !e.data.sourceEventId
      )
        issues.push({
          ...debugIssue("sourceRequired"),
          stepId: s.id,
          eventId: e.id,
        });
      if (row.sourceStepId) {
        const source = preset.steps
          .slice(0, index)
          .find((x) => x.id === row.sourceStepId);
        const required =
          e.type === "scDelete"
            ? ["sc"]
            : e.type === "lotteryAward"
              ? ["lotteryStart"]
              : e.type === "pocketAward"
                ? ["pocketStart"]
                : e.type === "honor"
                  ? ["guard"]
                  : e.type === "reply" || e.type === "recall"
                    ? ["chat", "reply", "mixedText", "emoticon"]
                    : [];
        if (
          required.length &&
          source &&
          !source.events.some((r) =>
            required.includes(
              config.events.find((x) => x.id === r.eventId)?.type ?? "",
            ),
          )
        )
          issues.push({
            ...debugIssue("sourceRequired"),
            stepId: s.id,
            eventId: e.id,
          });
      }
      if (
        ["lotteryAward", "pocketAward"].includes(e.type) &&
        (row.overrides?.winnerSource ??
          e.data.winnerSource ??
          debugEventDefaults(e.type).winnerSource) !== "all" &&
        !row.participantStepId
      )
        issues.push({
          ...debugIssue("participantsRequired"),
          stepId: s.id,
          eventId: e.id,
        });
    }
  }
  return issues;
}

export function debugIssueMessage(issue: DebugIssue, config: DebugTestConfig, preset?: DebugSendingPreset): string {
  const message = uiText(issue.key as UiMessageKey, issue.params);
  const name = config.events.find(event => event.id === issue.eventId)?.name
    ?? preset?.steps.find(step => step.id === issue.stepId)?.name;
  return name ? uiText("debugPanel.namedIssue", { name, message }) : message;
}
