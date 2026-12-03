import {
  debugEventKinds,
  type DebugEventKind,
  type DebugEventData,
} from "./debugModel.ts";
export const debugEventCategories = [
  {
    id: "messages",
    types: ["chat", "emoticon", "mixedText", "reply", "recall"],
  },
  {
    id: "interaction",
    types: [
      "entry",
      "follow",
      "specialFollow",
      "mutualFollow",
      "share",
      "like",
    ],
  },
  {
    id: "revenue",
    types: [
      "freeGift",
      "gift",
      "blindGift",
      "sc",
      "scDelete",
      "guard",
      "honor",
    ],
  },
  {
    id: "activity",
    types: [
      "lotteryStart",
      "lotteryEnd",
      "lotteryAward",
      "pocketStart",
      "pocketAward",
    ],
  },
  {
    id: "moderation",
    types: [
      "block",
      "silentOn",
      "silentOff",
      "adminAdd",
      "adminRemove",
      "adminList",
      "roomChange",
    ],
  },
  {
    id: "system",
    types: [
      "liveStart",
      "liveEnd",
      "warning",
      "cutOff",
      "lock",
      "coverAudit",
      "contentAudit",
    ],
  },
  {
    id: "statistics",
    types: [
      "watched",
      "online",
      "rankCount",
      "likes",
      "fans",
      "fansClub",
      "guardProfile",
      "rankSnapshot",
    ],
  },
] as const;
export { debugEventKinds };
export type DebugDataField = keyof DebugEventData;
export function debugEditorFieldVisible(
  field: DebugDataField,
  data: DebugEventData,
): boolean {
  if (["value", "start", "increment", "minimum", "maximum"].includes(field))
    return (data.statsMode ?? "fixed") === "fixed"
      ? field === "value"
      : data.statsMode === "increment"
        ? field === "start" || field === "increment"
        : field === "minimum" || field === "maximum";
  if (field === "deleteCount") return (data.deleteMode ?? "count") === "count";
  if (field === "deletePercent") return data.deleteMode === "percent";
  if (field === "blockMinutes")
    return (data.blockPeriod ?? "custom") === "custom";
  if (field === "guardPrice") return data.guardPriceMode === "custom";
  if (field === "guardPrices")
    return (data.guardPriceMode ?? "level") === "level";
  if (field === "honorFirst" || field === "honorSecond")
    return data.honorTemplate === "custom";
  if (field === "winnerCount") return data.winnerCountMode === "custom";
  if (field === "minimumLevel")
    return (
      data.silentType === "level" ||
      data.silentType === "medal" ||
      (data.rules?.silentType?.mode === "candidates" &&
        !!data.rules.silentType.values?.some(
          (x) => x.value === "level" || x.value === "medal",
        ))
    );
  if (field === "requireText")
    return data.customRequirement ?? data.requirement === "custom";
  if (field === "lockMinutes") return data.lockExpiry !== "missing";
  if (field === "fansClubCount") return !!data.includeFansClub;
  if (field === "receivedCount") return !!data.partialWinners;
  if (field === "duration" && data.scDurationMode === "amount") return false;
  return true;
}
export function debugSourceTypes(type: DebugEventKind): DebugEventKind[] {
  switch (type) {
    case "recall":
      return ["chat", "emoticon", "mixedText", "reply"];
    case "reply":
      return ["chat", "emoticon", "mixedText", "reply"];
    case "scDelete":
      return ["sc"];
    case "lotteryAward":
      return ["lotteryStart"];
    case "pocketAward":
      return ["pocketStart"];
    case "honor":
      return ["guard"];
    case "lotteryEnd":
      return ["lotteryStart"];
    case "liveEnd":
      return ["liveStart"];
    default:
      return [];
  }
}
export const debugNumericFields: Partial<
  Record<DebugEventKind, DebugDataField[]>
> = {
  freeGift: ["comboCount", "comboInterval", "duplicateCount"],
  gift: ["comboCount", "comboInterval", "duplicateCount"],
  blindGift: ["blindId", "blindPrice", "boxes", "comboCount", "comboInterval"],
  sc: ["scPrice", "duration"],
  scDelete: ["deleteCount", "deletePercent"],
  recall: ["deleteCount", "deletePercent"],
  guard: ["guardCount", "guardPrice"],
  honor: ["honorCount", "achievementLevel"],
  lotteryStart: ["awardCount", "duration", "elapsedSeconds"],
  lotteryAward: ["winnerCount", "receivedCount"],
  pocketStart: ["duration", "totalPrice", "elapsedSeconds"],
  pocketAward: ["winnerCount", "receivedCount"],
  guardProfile: ["roomGuardCount", "achievement"],
  rankSnapshot: ["rankSize", "rankScore", "accompany"],
  block: ["targetCount", "blockMinutes"],
  silentOn: ["minimumLevel", "silentMinutes"],
  adminAdd: ["targetCount"],
  adminRemove: ["targetCount"],
  adminList: ["targetCount"],
  liveStart: ["startedMinutesAgo"],
  lock: ["lockMinutes"],
  watched: ["value", "start", "increment", "minimum", "maximum"],
  online: ["value", "start", "increment", "minimum", "maximum"],
  rankCount: ["value", "start", "increment", "minimum", "maximum"],
  likes: ["value", "start", "increment", "minimum", "maximum"],
  fans: ["value", "start", "increment", "minimum", "maximum", "fansClubCount"],
  fansClub: ["value", "start", "increment", "minimum", "maximum"],
  like: ["likeCount"],
};
export const debugTextFields: Partial<
  Record<DebugEventKind, DebugDataField[]>
> = {
  blindGift: ["blindName"],
  honor: ["honorFirst", "honorSecond"],
  lotteryStart: ["awardName", "participationCommand", "requireText"],
  pocketStart: ["participationCommand"],
  roomChange: ["roomTitle", "parentArea", "area"],
  warning: ["text"],
  cutOff: ["text"],
  lock: ["text"],
  audit: [],
  pocketAward: ["hitDanmu"],
  online: ["displayText"],
  rankCount: ["displayText"],
};
export const debugSelectFields: Partial<
  Record<DebugEventKind, { field: DebugDataField; values: readonly string[] }[]>
> = {
  sc: [{ field: "translationMode", values: ["none", "sample", "custom"] }],
  scDelete: [{ field: "deleteMode", values: ["count", "percent"] }],
  recall: [{ field: "deleteMode", values: ["count", "percent"] }],
  guard: [
    { field: "guardAction", values: ["开通", "续费", "升级", "降级"] },
    { field: "guardMode", values: ["fixed", "weighted"] },
    { field: "guardUnit", values: ["month", "day"] },
    { field: "guardPriceMode", values: ["level", "custom"] },
  ],
  honor: [
    { field: "honorTemplate", values: ["threshold", "custom"] },
    { field: "honorSource", values: ["monthly", "history"] },
  ],
  lotteryStart: [],
  lotteryAward: [
    { field: "winnerSource", values: ["participants", "all"] },
    { field: "winnerCountMode", values: ["activity", "custom"] },
  ],
  pocketAward: [
    { field: "winnerSource", values: ["participants", "all"] },
    { field: "winnerCountMode", values: ["activity", "custom"] },
  ],
  block: [
    { field: "blockPeriod", values: ["hour", "day", "forever", "custom"] },
  ],
  silentOn: [
    { field: "silentType", values: ["level", "medal", "member", "all"] },
  ],
  audit: [{ field: "auditType", values: ["cover", "content"] }],
  lock: [{ field: "lockExpiry", values: ["provided", "missing"] }],
  ...Object.fromEntries(
    ["watched", "online", "rankCount", "likes", "fans", "fansClub"].map(
      (type) => [
        type,
        [{ field: "statsMode", values: ["fixed", "increment", "range"] }],
      ],
    ),
  ),
};
