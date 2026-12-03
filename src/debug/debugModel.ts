import { debugSystemPreset } from "./debugSystemPresets.ts";
import type {
  DanmakuEvent,
  DanmakuUser,
  GuardLevel,
} from "../protocol/types.ts";
export const debugEventKinds = [
  "chat",
  "emoticon",
  "mixedText",
  "reply",
  "recall",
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
  "scDelete",
  "guard",
  "honor",
  "lotteryStart",
  "lotteryAward",
  "pocketStart",
  "pocketAward",
  "block",
  "silentOn",
  "silentOff",
  "adminAdd",
  "adminRemove",
  "adminList",
  "roomChange",
  "liveStart",
  "liveEnd",
  "warning",
  "cutOff",
  "lock",
  "audit",
  "coverAudit",
  "contentAudit",
  "lotteryEnd",
  "guardProfile",
  "rankSnapshot",
  "watched",
  "online",
  "rankCount",
  "likes",
  "fans",
  "fansClub",
] as const;
export type DebugEventKind = (typeof debugEventKinds)[number];
export type DebugLevelRule = {
  mode: "fixed" | "range" | "weighted";
  value: number;
  min: number;
  max: number;
  weights: { value: number; weight: number }[];
};
export interface DebugViewerGroup {
  id: string;
  name: string;
  count: number;
  weight: number;
  identity: "viewer" | "admin" | "mixed";
  adminPercent: number;
  guardMode: "fixed" | "weighted";
  guard: GuardLevel;
  guardWeights: [number, number, number, number];
  glory: DebugLevelRule;
  userLevel: DebugLevelRule;
  currentRank?: DebugLevelRule;
  medalLevel: DebugLevelRule;
  medalPercent: number;
  lightPercent: number;
  currentMedalPercent: number;
  medalName: string;
  otherAnchorName: string;
  nameTemplate?: string;
  avatars: string[];
}
export interface DebugGiftOption {
  resources?: import("../protocol/gifts.ts").GiftIconInfo;
  id: string;
  giftId: number;
  name: string;
  price: number;
  min: number;
  max: number;
  weight: number;
  icon?: string;
  custom?: boolean;
}
export interface DebugContentSet {
  translations?: string[];
  id: string;
  name: string;
  weight: number;
  order: "random" | "sequential";
  messages: string[];
}
export interface DebugMedia {
  textual?: boolean;
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  weight: number;
  unique?: string;
}
export interface DebugValueRule {
  mode: "fixed" | "range" | "candidates";
  min?: number;
  max?: number;
  order?: "random" | "sequential";
  values?: { value: string | number; weight: number }[];
}
export type DebugContentTemplatePart =
  | { kind: "text"; text: string }
  | { kind: "set"; setId?: string; name: string };

export interface DebugEventData {
  blindResources?: import("../protocol/gifts.ts").GiftIconInfo;
  resourceRoomId?: number;
  reason?: string;
  guardCaptainCount?: number;
  guardAdmiralCount?: number;
  guardGovernorCount?: number;
  purchaseEffectIds?: number[];
  guardEffectTier?: number;
  guardEffectMode?: "auto" | "manual" | "none";
  rankKind?: "contribution" | "guard" | "both";
  rankScore?: number;
  accompany?: number;
  includeFansClub?: boolean;
  fansClubCount?: number;
  roomVariants?: {
    id: string;
    title: string;
    parentArea: string;
    area: string;
    weight: number;
  }[];
  honorLinked?: boolean;
  guardCoherent?: boolean;
  rules?: Record<string, DebugValueRule>;
  sourceEventId?: string;
  sourcePolicy?: "latest" | "oldest" | "random";
  rpType?: number;
  elapsedSeconds?: number;
  receivedCount?: number;
  partialWinners?: boolean;
  awardDistribution?: "ordered" | "random";
  hitDanmu?: string;
  giftRequired?: boolean;
  customRequirement?: boolean;
  participantFilter?: "source" | "command" | "gift";
  lockExpiry?: "provided" | "missing";
  scDurationMode?: "custom" | "amount";
  roomGuardCount?: number;
  achievement?: number;
  rankSize?: number;
  isAutoDanmaku?: boolean;
  phoneVerified?: boolean;
  danmakuSendType?: number;
  guardEffect?: import("../protocol/types.ts").GuardEffectInfo;
  honorEffectId?: number;
  honorHeadmap?: string;
  honorReach?: string;
  text?: string;
  contentMode?: "fixed" | "sets" | "compose" | "command";
  contentSets?: DebugContentSet[];
  contentTemplate?: DebugContentTemplatePart[];
  command?: string;
  media?: DebugMedia[];
  mixedText?: string;
  emoteToken?: string;
  gifts?: DebugGiftOption[];
  giftNature?: "free" | "normal" | "blind";
  blindId?: number;
  blindName?: string;
  blindPrice?: number;
  boxes?: number;
  combo?: boolean;
  comboCount?: number;
  comboInterval?: number;
  comboMode?: "both" | "sends" | "update";
  duplicate?: boolean;
  duplicateCount?: number;
  scAmounts?: {
    id: string;
    kind: "fixed" | "range";
    min: number;
    max: number;
    weight: number;
  }[];
  scAmountOrder?: "random" | "sequential";
  scPrice?: number;
  duration?: number;
  translationMode?: "none" | "sample" | "custom";
  translation?: string;
  deleteCount?: number;
  deletePercent?: number;
  deleteMode?: "count" | "percent";
  replyGroupId?: string;
  guardAction?: "开通" | "续费" | "升级" | "降级";
  guardMode?: "fixed" | "weighted";
  guardLevel?: GuardLevel;
  guardWeights?: number[];
  previousGuardLevel?: GuardLevel;
  guardCount?: number;
  guardUnit?: "month" | "day";
  guardPrices?: number[];
  guardPriceMode?: "level" | "custom";
  guardPrice?: number;
  honorTemplate?: "threshold" | "custom";
  honorCount?: number;
  honorFirst?: string;
  honorSecond?: string;
  honorSource?: "monthly" | "history";
  achievementLevel?: number;
  activityName?: string;
  awardName?: string;
  awardCount?: number;
  participationCommand?: string;
  requirement?: "none" | "gift" | "custom";
  requiredGift?: DebugGiftOption;
  requireText?: string;
  totalPrice?: number;
  awards?: DebugGiftOption[];
  winnerSource?: "participants" | "all";
  winnerCountMode?: "activity" | "custom";
  winnerCount?: number;
  uniqueWinners?: boolean;
  excludePreviousWinners?: boolean;
  targetGroupId?: string;
  targetCount?: number;
  blockMinutes?: number;
  blockPeriod?: "hour" | "day" | "forever" | "custom";
  silentType?: "level" | "medal" | "member" | "all";
  minimumLevel?: number;
  silentMinutes?: number;
  roomTitle?: string;
  parentArea?: string;
  area?: string;
  startedMinutesAgo?: number;
  sessionName?: string;
  lockMinutes?: number;
  auditType?: "cover" | "content";
  statsMode?: "fixed" | "increment" | "range";
  value?: number;
  start?: number;
  increment?: number;
  minimum?: number;
  maximum?: number;
  displayText?: string;
  likeCount?: number;
}
export interface DebugEventConfig {
  id: string;
  name: string;
  type: DebugEventKind;
  enabled: boolean;
  viewerGroupId: string;
  data: DebugEventData;
}
export interface DebugTestConfig {
  id: string;
  name: string;
  audienceMode: "counts" | "weights";
  viewerCount: number;
  groups: DebugViewerGroup[];
  nicknameTemplate: string;
  nicknameWords: string[];
  anchorGroupId?: string;
  viewerReuse: "same" | "new";
  events: DebugEventConfig[];
}
export interface DebugStepEvent {
  id: string;
  eventId: string;
  count: number;
  weight: number;
  overrides?: DebugEventData;
  sourceStepId?: string;
  participantStepId?: string;
}
export interface DebugSendingStep {
  id: string;
  name: string;
  kind: "send" | "wait";
  waitSeconds: number;
  events: DebugStepEvent[];
  mode: "mixed" | "ordered" | "continuous";
  endMode?: "count" | "duration";
  minutes: number;
  interval: number;
  gapMode: "fixed" | "random";
  randomMin: number;
  randomMax: number;
  overrideViewers: boolean;
  viewerSourceStepId?: string;
  viewerGroupId: string;
  viewerCount: number;
  partition: boolean;
  batchSize: number;
  batchGap: number;
  uniquePerBatch: boolean;
}
export interface DebugRequirement {
  eventId: string;
  name: string;
  type: DebugEventKind;
}
export interface DebugSendingPreset {
  configId?: string;
  id: string;
  name: string;
  steps: DebugSendingStep[];
  repeats: number;
  requirements: DebugRequirement[];
}
export interface DebugLibrary {
  configs: DebugTestConfig[];
  presets: DebugSendingPreset[];
  selectedConfigId: string;
  selectedPresetId: string;
}
export interface DebugIssue {
  key: string;
  params?: Record<string, string | number>;
  stepId?: string;
  eventId?: string;
}
export interface DebugRunRecord {
  updates?: DebugStateUpdate[];
  id: string;
  stepId: string;
  eventId: string;
  eventName: string;
  type: DebugEventKind;
  round: number;
  user?: DanmakuUser;
  events: DanmakuEvent[];
  sourceIds: string[];
  data: DebugEventData;
}
export type DebugStateUpdate =
  | { kind: "room"; state: import("../protocol/types.ts").ConnState }
  | {
      kind: "activity";
      fact: import("../events/activityLifecycle.ts").ActivityFacts;
    }
  | {
      kind: "rank";
      update: import("../protocol/laplaceCompatibility.ts").LaplaceStateUpdate;
    }
  | {
      kind: "insights";
      contribution?: import("../protocol/roomInsights.ts").ContributionRank;
      guard?: import("../protocol/roomInsights.ts").GuardPage;
    };
export type DebugRunStatus =
  "idle" | "running" | "paused" | "completed" | "blocked" | "ended";
export interface DebugRuntimeState {
  resourceRoomId?: number;
  connected: boolean;
  running: boolean;
  status: DebugRunStatus;
  sent: number;
  eventCount: number;
  total: number | null;
  round: number;
  rounds: number;
  configName: string;
  presetName: string;
  stepId?: string;
  issue?: DebugIssue;
  records: DebugRunRecord[];
}
export const newDebugId = () => crypto.randomUUID();
export function debugLevel(value: number, min = 0, max = 30): DebugLevelRule {
  return {
    mode: "fixed",
    value,
    min,
    max,
    weights: [
      { value, weight: 70 },
      { value: max, weight: 30 },
    ],
  };
}
export function createDebugViewerGroup(name: string): DebugViewerGroup {
  return {
    id: newDebugId(),
    name,
    count: 10,
    weight: 100,
    identity: "viewer",
    adminPercent: 0,
    guardMode: "fixed",
    guard: 0,
    guardWeights: [70, 20, 8, 2],
    glory: debugLevel(10, 0, 40),
    userLevel: debugLevel(10, 0, 60),
    medalLevel: debugLevel(5, 1, 30),
    medalPercent: 100,
    lightPercent: 100,
    currentMedalPercent: 100,
    medalName: "测试",
    otherAnchorName: "测试主播",
    avatars: [],
  };
}
export function debugEventDefaults(type: DebugEventKind): DebugEventData {
  const content: DebugEventData = {
    contentMode: "fixed",
    text: "测试弹幕",
    contentSets: [],
    command: "报名",
  };
  const combo: DebugEventData = {
    combo: false,
    comboCount: 3,
    comboInterval: 200,
    comboMode: "both",
    duplicate: false,
    duplicateCount: 2,
  };
  const gift = {
    id: "debug-default-gift",
    giftId: 1,
    name: "辣条",
    price: 0.1,
    min: 1,
    max: 1,
    weight: 100,
  };
  if (["chat", "reply"].includes(type))
    return { ...content, ...(type === "reply" ? { replyGroupId: "all" } : {}) };
  if (type === "mixedText")
    return {
      ...content,
      mixedText: "",
      media: [],
    };
  if (type === "emoticon") return { media: [] };
  if (type === "like") return { likeCount: 1 };
  if (["freeGift", "gift", "blindGift"].includes(type))
    return {
      ...combo,
      giftNature:
        type === "freeGift"
          ? "free"
          : type === "blindGift"
            ? "blind"
            : "normal",
      gifts: [],
      ...(type === "blindGift"
        ? { blindId: 0, blindName: "", blindPrice: 0, boxes: 1 }
        : {}),
    };
  if (type === "sc")
    return {
      ...content,
      text: "谢谢主播，继续加油",
      scPrice: 30,
      duration: 60,
      translationMode: "none",
      translation: "",
    };
  if (type === "scDelete" || type === "recall")
    return { deleteMode: "count", deleteCount: 1, deletePercent: 100 };
  if (type === "guard")
    return {
      guardAction: "开通",
      guardMode: "fixed",
      guardLevel: 3,
      guardWeights: [0, 70, 20, 10],
      guardCount: 1,
      guardUnit: "month",
      guardPriceMode: "level",
      guardPrices: [198, 1998, 19998],
      guardPrice: 19998,
    };
  if (type === "honor")
    return {
      honorTemplate: "threshold",
      honorCount: 1000,
      honorFirst: "恭喜主播<%测试主播%>",
      honorSecond: "舰队规模突破<%1000%>",
      honorSource: "monthly",
      achievementLevel: 1,
    };
  if (type === "lotteryStart" || type === "pocketStart")
    return {
      activityName: type === "lotteryStart" ? "测试天选" : "测试红包",
      awardName: "测试奖品",
      awardCount: 1,
      duration: 60,
      participationCommand: "报名",
      requirement: "none",
      requireText: "",
      requiredGift: { ...gift },
      ...(type === "pocketStart" ? { totalPrice: 1 } : {}),
      awards: type === "pocketStart" ? [{ ...gift }] : [],
    };
  if (type === "lotteryAward" || type === "pocketAward")
    return {
      winnerSource: "participants",
      winnerCountMode: "activity",
      winnerCount: 1,
      receivedCount: 1,
      uniqueWinners: true,
      excludePreviousWinners: false,
    };
  if (["block", "adminAdd", "adminRemove", "adminList"].includes(type))
    return {
      targetGroupId: "all",
      targetCount: 1,
      ...(type === "block"
        ? { blockMinutes: 60, blockPeriod: "hour" as const }
        : {}),
    };
  if (type === "silentOn")
    return { silentType: "all", minimumLevel: 1, silentMinutes: 60 };
  if (type === "roomChange")
    return { roomTitle: "测试直播间", parentArea: "生活", area: "日常" };
  if (type === "guardProfile") return { roomGuardCount: 100, achievement: 0 };
  if (type === "rankSnapshot")
    return {
      rankSize: 10,
      rankScore: 1000,
      accompany: 30,
      targetGroupId: "all",
    };
  if (type === "liveStart")
    return { startedMinutesAgo: 0 };
  if (type === "warning") return { text: "直播间被超管警告" };
  if (type === "cutOff") return { text: "直播间被超管切断" };
  if (type === "lock") return { text: "直播间被封禁", lockMinutes: 60 };
  if (type === "audit") return { auditType: "cover", text: "" };
  if (
    ["watched", "online", "rankCount", "likes", "fans", "fansClub"].includes(
      type,
    )
  )
    return {
      statsMode: "fixed",
      value: 100,
      start: 0,
      increment: 1,
      minimum: 0,
      maximum: 1000,
      displayText: "",
    };
  return {};
}
export function createDebugEventConfig(
  type: DebugEventKind,
  name: string,
): DebugEventConfig {
  return {
    id: newDebugId(),
    type,
    name,
    enabled: true,
    viewerGroupId: "all",
    data: {
      ...debugEventDefaults(type),
      ...(debugSystemPreset(type) ? { reason: debugSystemPreset(type) } : {}),
      ...(type === "guard" ? { guardCoherent: true } : {}),
      ...(["gift", "freeGift", "blindGift"].includes(type)
        ? {
            gifts: [],
            ...(type === "blindGift"
              ? { blindId: 0, blindName: "", blindPrice: 0 }
              : {}),
          }
        : {}),
    },
  };
}
export function createDebugStep(name: string): DebugSendingStep {
  return {
    id: newDebugId(),
    name,
    kind: "send",
    waitSeconds: 2,
    events: [],
    mode: "mixed",
    minutes: 1,
    interval: 200,
    gapMode: "fixed",
    randomMin: 100,
    randomMax: 300,
    overrideViewers: false,
    viewerGroupId: "all",
    viewerCount: 10,
    partition: false,
    batchSize: 50,
    batchGap: 2,
    uniquePerBatch: false,
  };
}

export function getDebugStepEndMode(
  step: DebugSendingStep,
): "count" | "duration" {
  return step.endMode ?? (step.mode === "continuous" ? "duration" : "count");
}
