import { debugEditorFieldVisible } from "../debugCatalog.ts";
import {
  createDebugEventConfig,
  type DebugEventConfig,
  type DebugSendingPreset,
  type DebugSendingStep,
  type DebugEventData,
  type DebugEventKind,
} from "../debugModel.ts";
export function debugVisibleRecordData(
  data: DebugEventData,
  type: DebugEventKind,
): DebugEventData {
  const hidden = new Set([
    "rules",
    "roomVariants",
    "guardEffect",
    "sourceEventId",
    "honorEffectId",
    "honorHeadmap",
    "honorReach",
    "media",
    "gifts",
    "awards",
    "contentSets",
    "contentTemplate",
    "requiredGift",
    "activityName",
  ]);
  const contentMode = data.contentMode ?? "fixed";
  if (data.giftRequired !== undefined || data.customRequirement !== undefined)
    hidden.add("requirement");
  if (contentMode !== "fixed") hidden.add("text");
  if (contentMode !== "command") hidden.add("command");
  if (!["chat", "reply", "sc"].includes(type))
    for (const key of ["contentMode", "command"]) hidden.add(key);
  if (["mixedText", "emoticon"].includes(type)) hidden.add("text");
  if (
    type === "emoticon" ||
    (type === "mixedText" && (data.media?.length ?? 0) > 1)
  )
    hidden.add("emoteToken");
  if (type === "emoticon") hidden.add("mixedText");
  if (!["online", "rankCount"].includes(type)) hidden.add("displayText");
  if (type === "lotteryStart") hidden.add("totalPrice");
  if (!data.combo)
    for (const key of ["comboCount", "comboInterval", "comboMode"])
      hidden.add(key);
  if (!data.duplicate) hidden.add("duplicateCount");
  if (data.translationMode !== "custom") hidden.add("translation");
  return Object.fromEntries(
    Object.entries(data).filter(
      ([key, value]) =>
        !hidden.has(key) &&
        debugEditorFieldVisible(key as keyof DebugEventData, data) &&
        value !== undefined &&
        value !== "",
    ),
  );
}
export function replaceDebugStepViewerGroup(
  step: DebugSendingStep,
  oldId: string,
  newId: string,
): DebugSendingStep {
  return {
    ...step,
    viewerGroupId: step.viewerGroupId === oldId ? newId : step.viewerGroupId,
    events: step.events.map((item) =>
      item.overrides
        ? {
            ...item,
            overrides: {
              ...item.overrides,
              ...(item.overrides.targetGroupId === oldId
                ? { targetGroupId: newId }
                : {}),
              ...(item.overrides.replyGroupId === oldId
                ? { replyGroupId: newId }
                : {}),
            },
          }
        : item,
    ),
  };
}
export function debugGiftQuantities(event: DebugEventConfig, count: number) {
  const data = {
    ...createDebugEventConfig(event.type, event.name).data,
    ...event.data,
  };
  const blind =
    data.giftNature === "blind" ||
    (data.giftNature === undefined && event.type === "blindGift");
  const combo = data.combo ? Math.max(1, data.comboCount ?? 1) : 1;
  const boxes = blind ? Math.max(1, data.boxes ?? 1) : 1;
  const options = data.gifts ?? [];
  return {
    boxes: blind ? count * combo * boxes : 0,
    min: blind
      ? count * combo * boxes
      : count *
        combo *
        Math.min(...options.map((g) => g.min), ...(options.length ? [] : [0])),
    max: blind
      ? count * combo * boxes
      : count * combo * Math.max(0, ...options.map((g) => g.max)),
    combo,
  };
}
export function replaceDebugEventReferences(
  preset: DebugSendingPreset,
  oldEvents: DebugEventConfig[],
  replacement: DebugEventConfig,
): DebugSendingPreset {
  const ids = new Set(oldEvents.map((e) => e.id));
  return {
    ...preset,
    steps: preset.steps.map((s) => ({
      ...s,
      events: s.events.map((e) =>
        ids.has(e.eventId)
          ? {
              ...e,
              eventId: replacement.id,
              ...(oldEvents.find((old) => old.id === e.eventId)?.type !==
              replacement.type
                ? {
                    overrides: undefined,
                    sourceStepId: undefined,
                    participantStepId: undefined,
                  }
                : {}),
            }
          : e,
      ),
    })),
    requirements: preset.requirements
      .filter((r) => !ids.has(r.eventId))
      .concat({
        eventId: replacement.id,
        name: replacement.name,
        type: replacement.type,
      }),
  };
}
