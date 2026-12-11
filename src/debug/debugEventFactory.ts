import { resolveDebugContent } from "./debugContent.ts";
import {
  debugPurchaseEffectId,
  debugManualPurchaseTier,
} from "./debugPurchaseEffects.ts";
import type {
  DanmakuEvent,
  DanmakuUser,
  GuardLevel,
} from "../protocol/types.ts";
import { MsgType } from "../protocol/eventTypeCodes.ts";
import { DEBUG_ROOM_ID } from "./debugRoom.ts";
import { debugEventDefaults } from "./debugModel.ts";
import { resolveDebugValues, scDurationForAmount } from "./debugValueRules.ts";
import { profileFromAchievementLevel } from "../protocol/roomGuardProfile.ts";
import { GUARD_HONOR_TIERS } from "../protocol/guardHonor.ts";
import type { DebugStateUpdate } from "./debugModel.ts";
import { debugGuardChoices } from "./debugGuardRules.ts";
import type {
  DebugEventConfig,
  DebugEventData,
  DebugLevelRule,
  DebugRunRecord,
  DebugTestConfig,
} from "./debugModel.ts";
export function weighted<T>(
  rows: T[],
  weight: (row: T) => number,
  random: () => number,
): T | undefined {
  const sum = rows.reduce((n, x) => n + Math.max(0, weight(x)), 0);
  if (!sum) return undefined;
  let value = random() * sum;
  return (
    rows.find((x) => (value -= Math.max(0, weight(x))) < 0) ??
    rows[rows.length - 1]
  );
}
export function createDebugEventFactory(now = Date.now, random = Math.random) {
  let serial = 0,
    poolSerial = 0;
  const epoch = crypto.randomUUID(),
    cursors = new Map<string, number>();
  const integer = (a: number, b: number) =>
    Math.floor(a + random() * (b - a + 1));
  const level = (r: DebugLevelRule) =>
    r.mode === "fixed"
      ? r.value
      : r.mode === "range"
        ? integer(r.min, r.max)
        : (weighted(r.weights, (x) => x.weight, random)?.value ?? 0);
  function viewers(config: DebugTestConfig) {
    poolSerial++;
    const result: { groupId: string; user: DanmakuUser }[] = [];
    const sum = config.groups.reduce((n, g) => n + g.weight, 0);
    let allocated = 0;
    for (const [gi, g] of config.groups.entries()) {
      const count =
        config.audienceMode === "counts"
          ? g.count
          : gi === config.groups.length - 1
            ? config.viewerCount - allocated
            : Math.floor((config.viewerCount * g.weight) / (sum || 1));
      allocated += count;
      for (let i = 0; i < count; i++) {
        const index = result.length + 1;
        const current = random() * 100 < g.currentMedalPercent;
        const template =
          g.nameTemplate || config.nicknameTemplate || "测试观众{序号}";
        const uname = template
          .replace(/\{序号\}/g, String(index))
          .replace(
            /\{随机昵称\}/g,
            () =>
              config.nicknameWords[
                integer(0, Math.max(0, config.nicknameWords.length - 1))
              ] || "观众",
          )
          .replace(/\{随机数字(?::(\d+))?\}/g, (_match, digits) =>
            Array.from({ length: Number(digits) || 4 }, () =>
              String(integer(0, 9)),
            ).join(""),
          )
          .replace(/\{观众组\}/g, g.name);
        const guard = (
          g.guardMode === "fixed"
            ? g.guard
            : (weighted([0, 1, 2, 3], (n) => g.guardWeights[n], random) ?? 0)
        ) as GuardLevel;
        result.push({
          groupId: g.id,
          user: {
            uid: `debug-viewer-${epoch}-${poolSerial}-${index}`,
            uname,
            guardLevel: guard,
            isAnchor: g.id === config.anchorGroupId,
            isAdmin:
              g.identity === "admin" ||
              (g.identity === "mixed" && random() * 100 < g.adminPercent),
            avatar: g.avatars.length
              ? g.avatars[integer(0, g.avatars.length - 1)]
              : undefined,
            wealthLevel: level(g.glory),
            userLevel: level(g.userLevel),
            currentRank: g.currentRank
              ? level(g.currentRank) || undefined
              : undefined,
            ...(random() * 100 < g.medalPercent
              ? {
                  medal: {
                    name: g.medalName,
                    level: level(g.medalLevel),
                    guardLevel: current ? guard : 0,
                    anchorName: current ? "测试主播" : g.otherAnchorName,
                    anchorRoomId: current ? DEBUG_ROOM_ID : DEBUG_ROOM_ID + 1,
                    isCurrentRoom: current,
                    isLighted: random() * 100 < g.lightPercent,
                  },
                }
              : {}),
          },
        });
      }
    }
    return result;
  }
  function create(
    config: DebugEventConfig,
    data: DebugEventData,
    user: DanmakuUser | undefined,
    records: DebugRunRecord[],
    sourceStepId?: string,
    participantStepId?: string,
    allUsers: DanmakuUser[] = [],
    currentRound = records.length ? records[records.length - 1].round : 0,
  ): {
    events: DanmakuEvent[];
    sourceIds: string[];
    gap: number;
    data: DebugEventData;
    updates?: DebugStateUpdate[];
  } {
    data = resolveDebugValues(
      { ...debugEventDefaults(config.type), ...data },
      config.id,
      cursors,
      random,
    );
    const id = `debug-${epoch}-${++serial}`,
      ts = now(),
      type = config.type;
    const e: DanmakuEvent = {
      id,
      dedupe: id,
      roomId: DEBUG_ROOM_ID,
      ts,
      msgType: MsgType.Danmu,
      user: user ? structuredClone(user) : undefined,
    };
    let sourceRecords: DebugRunRecord[] | undefined;
    const sources = () => sourceRecords ??= records.filter(
      (r) =>
        r.round === currentRound &&
        (!sourceStepId || r.stepId === sourceStepId) &&
        (!data.sourceEventId || r.eventId === data.sourceEventId),
    );
    const used = new Set(
      ["recall", "scDelete"].includes(type) ? records
        .filter(r => r.round === currentRound && ["recall", "scDelete"].includes(r.type))
        .flatMap(r => r.sourceIds) : [],
    );
    const choose = <T>(items: T[]): T | undefined =>
      data.sourcePolicy === "oldest"
        ? items[0]
        : data.sourcePolicy === "random"
          ? items[integer(0, items.length - 1)]
          : items[items.length - 1];
    const orderTargets = <T>(items: T[]) =>
      data.sourcePolicy === "oldest"
        ? [...items]
        : data.sourcePolicy === "random"
          ? items
              .map((x) => ({ x, n: random() }))
              .sort((a, b) => a.n - b.n)
              .map((x) => x.x)
          : [...items].reverse();
    let sourceIds: string[] = [];
    const text = () => {
      const content = resolveDebugContent(data, config.id, cursors, random);
      if (type === "sc" && content.translation?.trim()) {
        data.translationMode = "custom";
        data.translation = content.translation;
      }
      return content.text;
    };
    const sourceEvents = (kind: DebugEventConfig["type"]) =>
      sources().filter((r) => r.type === kind).flatMap((r) => r.events);
    if (
      type === "guardProfile" &&
      [
        data.guardCaptainCount,
        data.guardAdmiralCount,
        data.guardGovernorCount,
      ].some((n) => n !== undefined)
    ) {
      data.roomGuardCount =
        (data.guardCaptainCount ?? 0) +
        (data.guardAdmiralCount ?? 0) +
        (data.guardGovernorCount ?? 0);
      data.achievement = data.roomGuardCount;
    }
    if (type === "guardProfile") data.achievement = data.roomGuardCount ?? 0;
    if (type === "guardProfile")
      return {
        events: [],
        sourceIds: [],
        gap: 0,
        data,
        updates: [
          {
            kind: "room",
            state: {
              status: "connected",
              roomId: DEBUG_ROOM_ID,
              roomGuardProfile: {
                ...profileFromAchievementLevel(
                  data.achievement ?? data.roomGuardCount ?? 0,
                  "room-info",
                  data.roomGuardCount ?? 0,
                ),
                roomId: DEBUG_ROOM_ID,
                counts: {
                  captain: data.guardCaptainCount ?? data.roomGuardCount ?? 0,
                  admiral: data.guardAdmiralCount ?? 0,
                  governor: data.guardGovernorCount ?? 0,
                },
              },
            },
          },
        ],
      };
    if (type === "rankSnapshot") {
      const toRow = (u: DanmakuUser, i: number) => ({
        uid: u.uid,
        rank: i + 1,
        name: u.uname,
        face: u.avatar,
        score: Math.max(0, (data.rankScore ?? 1000) - i),
        accompany: data.accompany ?? 30,
        guardLevel:
          u.guardLevel === 1 ? 3 : u.guardLevel === 3 ? 1 : u.guardLevel,
        medal: u.medal
          ? { name: u.medal.name, level: u.medal.level }
          : undefined,
      });
      const rows = allUsers.slice(0, data.rankSize ?? 10).map(toRow);
      const guards = allUsers
        .filter((u) => u.guardLevel > 0)
        .slice(0, data.rankSize ?? 10)
        .map(toRow);
      const updates: DebugStateUpdate[] = [];
      if (data.rankKind !== "guard")
        updates.push({
          kind: "rank",
          update: {
            type: "online-rank-update",
            message: "在线榜",
            list: rows.map((u) => ({
              uid: u.uid,
              rank: u.rank,
              uname: u.name,
              face: u.face ?? "",
              score: String(u.score),
              guard_level: u.guardLevel,
              is_mystery: false,
            })),
          },
        });
      updates.push({
        kind: "insights",
        ...(data.rankKind !== "guard"
          ? { contribution: { users: rows, total: rows.length } }
          : {}),
        ...(data.rankKind !== "contribution"
          ? {
              guard: {
                top3: guards.slice(0, 3),
                users: guards,
                total: guards.length,
                page: 1,
              },
            }
          : {}),
      });
      return { events: [], sourceIds: [], gap: 0, data, updates };
    }
    if (type === "lotteryEnd") {
      const ended = new Set(
        records
          .flatMap((r) => r.updates ?? [])
          .filter((x) => x.kind === "activity")
          .map((x) => (x.kind === "activity" ? x.fact.activityId : undefined)),
      );
      const start = choose(
        sourceEvents("lotteryStart").filter((x) => !ended.has(x.lottery?.id)),
      );
      return {
        events: [],
        sourceIds: start ? [start.id] : [],
        gap: 0,
        data,
        updates: start
          ? [
              {
                kind: "activity",
                fact: {
                  roomId: DEBUG_ROOM_ID,
                  kind: "anchor",
                  activityId: start.lottery!.id!,
                  observedAt: ts,
                  endedAt: ts,
                },
              },
            ]
          : [],
      };
    }
    if (["chat", "mixedText", "emoticon", "reply"].includes(type)) {
      e.text = text();
      if (type === "reply") {
        const target = choose(
          sources()
            .flatMap((r) => r.events)
            .filter(
              (x) =>
                x.msgType === MsgType.Danmu &&
                (!data.replyGroupId ||
                  data.replyGroupId === "all" ||
                  allUsers.some((u) => u.uid === x.user?.uid)),
            ),
        );
        e.replyTo = target?.user;
        if (!sourceStepId && !data.sourceEventId && !target)
          e.replyTo = allUsers[integer(0, allUsers.length - 1)];
        sourceIds = target ? [target.id] : [];
      }
      if (type === "emoticon") {
        const m = weighted(data.media ?? [], (m) => m.weight, random);
        if (m) {
          e.emoticon = {
            url: m.url,
            width: m.width,
            height: m.height,
            unique: m.unique,
          };
          e.text = m.name;
        }
      }
      if (type === "mixedText") {
        e.text = data.mixedText ?? e.text;
        e.emotes = {};
        for (const m of data.media ?? []) {
          const token =
            !m.unique && data.emoteToken && data.media?.length === 1
              ? data.emoteToken
              : m.name.startsWith("[")
                ? m.name
                : `[${m.name}]`;
          e.emotes[token] = { url: m.url, width: m.width, height: m.height };
        }
      }
      e.isAutoDanmaku = data.isAutoDanmaku;
      e.danmakuSendType = data.danmakuSendType;
      if (e.user && data.phoneVerified !== undefined)
        e.user.phoneVerified = data.phoneVerified;
    } else if (type === "recall") {
      e.msgType = MsgType.Recall;
      const targets = orderTargets(
        sources()
          .flatMap((r) => r.events)
          .filter((x) => x.msgType === MsgType.Danmu && !used.has(x.id)),
      );
      const n =
        data.deleteMode === "percent"
          ? Math.ceil((targets.length * (data.deletePercent ?? 100)) / 100)
          : (data.deleteCount ?? 1);
      const selected = targets.slice(0, n),
        target = selected[0];
      e.recallTarget = target?.id;
      e.recallType = 1;
      e.text = "弹幕已撤回";
      sourceIds = selected.map((x) => x.id);
      const events = selected.map((x, i) => ({
        ...e,
        id: `${id}-${i}`,
        dedupe: `${id}-${i}`,
        recallTarget: x.id,
      }));
      const originals = [...events];
      if (data.duplicate)
        for (let n = 1; n < (data.duplicateCount ?? 2); n++)
          events.push(...originals.map((x) => structuredClone(x)));
      return { events, sourceIds, gap: 0, data };
    } else if (
      [
        "entry",
        "follow",
        "specialFollow",
        "mutualFollow",
        "share",
        "like",
      ].includes(type)
    ) {
      e.msgType = MsgType.Interact;
      e.interactKind = type as DanmakuEvent["interactKind"];
      e.text = (
        {
          entry: "进入直播间",
          follow: "关注了直播间",
          specialFollow: "特别关注了直播间",
          mutualFollow: "与主播互相关注",
          share: "分享了直播间",
          like: "点赞了直播间",
        } as Record<string, string>
      )[type];
      if (type === "like") e.likeCount = data.likeCount ?? 1;
    } else if (["freeGift", "gift", "blindGift"].includes(type)) {
      const g = weighted(data.gifts ?? [], (g) => g.weight, random)!;
      const nature =
        data.giftNature ??
        (type === "blindGift"
          ? "blind"
          : type === "freeGift"
            ? "free"
            : "normal");
      const count =
          nature === "blind"
            ? (data.boxes ?? integer(g.min, g.max))
            : integer(g.min, g.max),
        free = nature === "free",
        blind = nature === "blind",
        price = free ? 0 : g.price;
      e.msgType = MsgType.Gift;
      e.gift = {
        ...g.resources,
        id: g.giftId,
        name: g.name,
        count,
        price: price * 1000,
        coinType: free ? "silver" : "gold",
        total: price * count * 1000,
        icon: g.icon ?? g.resources?.icon,
        isFree: free,
        priceRmb: price,
        totalRmb: price * count,
        paymentRmb: (blind ? (data.blindPrice ?? 0) : price) * count,
        ...(blind
          ? {
              blindIcon: data.blindResources?.icon,
              blindWebp: data.blindResources?.webp,
              blindGif: data.blindResources?.gif,
              blindGiftId: data.blindId,
              blindGiftName: data.blindName,
              blindPriceRmb: data.blindPrice ?? 0,
              blindHitPriceRmb: price,
            }
          : {}),
      };
    } else if (type === "sc") {
      e.msgType = MsgType.SuperChat;
      e.text = text();
      e.sc = {
        price: data.scPrice ?? 30,
        message: e.text,
        duration:
          data.scDurationMode === "amount"
            ? scDurationForAmount(data.scPrice ?? 30)
            : (data.duration ?? 60),
        ...(data.translationMode === "custom"
          ? { trans: data.translation }
          : data.translationMode === "sample"
            ? { trans: "テストメッセージ" }
            : {}),
      };
    } else if (type === "scDelete") {
      e.msgType = MsgType.ScDeleted;
      const rows = orderTargets(
        sourceEvents("sc").filter((x) => !used.has(x.id)),
      );
      const n =
        data.deleteMode === "percent"
          ? Math.ceil((rows.length * (data.deletePercent ?? 100)) / 100)
          : (data.deleteCount ?? 1);
      e.scDeleteIds = rows.slice(0, n).map((x) => x.id);
      sourceIds = e.scDeleteIds;
    } else if (type === "guard") {
      const previousGuardLevel = user?.guardLevel ?? 0;
      let guard =
        ((data.guardMode === "weighted"
          ? weighted([1, 2, 3], (n) => data.guardWeights?.[n] ?? 0, random)
          : data.guardLevel) as 1 | 2 | 3) || 3;
      if (data.guardCoherent && user) {
        const choices = debugGuardChoices(data, user);
        const choice =
          choices.find(
            (x) => x.level === guard && x.action === data.guardAction,
          ) ?? weighted(choices, (x) => x.weight, random);
        if (choice) {
          guard = choice.level;
          data.guardAction = choice.action;
          data.guardLevel = guard;
        }
      }
      const price =
        data.guardPriceMode === "custom"
          ? (data.guardPrice ?? 0)
          : (data.guardPrices?.[guard - 1] ?? [198, 1998, 19998][guard - 1]);
      if (user) {
        user.guardLevel = guard;
        if (user.medal?.isCurrentRoom) user.medal.guardLevel = guard;
        e.user = structuredClone(user);
      }
      e.msgType = MsgType.GuardBuy;
      e.guard = {
        level: guard,
        count: data.guardCount ?? 1,
        unit: data.guardUnit === "day" ? "天" : "月",
        price: price * 1000,
        priceRmb: price,
        action: data.guardAction ?? "开通",
        roomGuardCount:
          (data.roomGuardCount !== undefined
            ? data.roomGuardCount +
              (previousGuardLevel === 0 ? 1 : 0)
            : undefined) ?? allUsers.filter((u) => u.guardLevel > 0).length,
        effect:
          (data.guardEffectMode ?? (data.guardEffect ? "manual" : "auto")) ===
          "none"
            ? undefined
            : data.guardEffect,
      };
      if (
        (data.guardEffectMode ?? (data.guardEffect ? "manual" : "auto")) ===
        "auto"
      ) {
        const id = debugPurchaseEffectId(guard, e.guard.roomGuardCount ?? 0);
        e.guard.effect = data.purchaseEffectIds?.includes(id)
          ? { source: 0, roomEffectId: id }
          : undefined;
      }
      if (
        data.guardEffectMode === "manual" &&
        debugManualPurchaseTier(data) !== undefined
      ) {
        const id = debugPurchaseEffectId(guard, debugManualPurchaseTier(data)!);
        e.guard.effect = data.purchaseEffectIds?.includes(id)
          ? { ...data.guardEffect, source: 0, roomEffectId: id }
          : undefined;
      }
    } else if (type === "honor") {
      const broadcaster = allUsers.find((u) => u.isAnchor);
      if (broadcaster) e.broadcaster = structuredClone(broadcaster);
      const guardSource = choose(sourceEvents("guard"));
      if (sourceStepId || data.sourceEventId)
        sourceIds = guardSource ? [guardSource.id] : [];
      if (data.honorLinked) {
        const count =
          (sourceStepId || data.sourceEventId
            ? guardSource?.guard?.roomGuardCount
            : data.roomGuardCount) ??
          guardSource?.guard?.roomGuardCount ??
          allUsers.filter((u) => u.guardLevel > 0).length;
        const tier = [...GUARD_HONOR_TIERS]
          .reverse()
          .find((x) => x.count <= count);
        data.honorCount = tier?.count ?? count;
        data.honorEffectId = tier?.effectId;
      }
      e.msgType = MsgType.GuardHonor;
      e.raw = {
        cmd:
          data.honorSource === "history"
            ? "GUARD_ACHIEVEMENT_ROOM"
            : "GUARD_FAME_GLORY_EVENT",
      };
      e.honor = {
        firstLine:
          data.honorTemplate === "custom"
            ? (data.honorFirst ?? "")
            : `恭喜主播<%${broadcaster?.uname ?? "测试主播"}%>`,
        secondLine:
          data.honorTemplate === "custom"
            ? (data.honorSecond ?? "")
            : `舰队规模突破<%${data.honorCount ?? 1000}%>`,
        threshold: data.honorCount,
        achievementLevel: data.achievementLevel,
        effectId: data.honorEffectId,
        headmapUrl: data.honorHeadmap,
        reachUrl: data.honorReach,
      };
      e.text = `${e.honor.firstLine} ${e.honor.secondLine}`.replace(
        /<%|%>/g,
        "",
      );
    } else if (
      ["lotteryStart", "lotteryAward", "pocketStart", "pocketAward"].includes(
        type,
      )
    ) {
      const pocket = type.startsWith("pocket"),
        award = type.endsWith("Award");
      e.msgType = pocket
        ? award
          ? MsgType.RedPocketWinner
          : MsgType.RedPocketStart
        : award
          ? MsgType.AnchorLotAward
          : MsgType.AnchorLotStart;
      const drawn = new Set(
        records
          .filter((r) => r.round === currentRound)
          .flatMap((r) => r.events)
          .filter(
            (x) =>
              x.msgType ===
              (pocket ? MsgType.RedPocketWinner : MsgType.AnchorLotAward),
          )
          .map((x) => x.lottery?.id),
      );
      const start = choose(
        sourceEvents(pocket ? "pocketStart" : "lotteryStart").filter(
          (x) => !drawn.has(x.lottery?.id),
        ),
      );
      const activityId = award ? start?.lottery?.id : serial;
      const pocketAwards = pocket
        ? award
          ? start?.lottery?.awards
          : data.awards?.map((g) => ({
              id: g.giftId,
              name: g.name,
              count: g.min,
            }))
        : undefined;
      const prizeNames =
        pocketAwards?.flatMap((a) =>
          Array.from({ length: Math.max(0, a.count) }, () => a.name),
        ) ?? [];
      e.lottery = {
        id: activityId,
        awardName:
          pocket && !award
            ? ""
            : (data.awardName ?? start?.lottery?.awardName ?? "测试奖品"),
        awardNum:
          !award && pocket
            ? 0
            : (data.awardCount ?? start?.lottery?.awardNum ?? 1),
        danmu: !pocket && !award ? data.participationCommand : undefined,
        maxTime: !pocket && !award ? (data.duration ?? 60) : undefined,
        waitTime: pocket && !award ? (data.duration ?? 60) : undefined,
        giftName:
          !pocket &&
          !award &&
          (data.giftRequired ?? data.requirement === "gift")
            ? data.requiredGift?.name
            : undefined,
        requireText:
          !pocket &&
          !award &&
          (data.customRequirement ?? data.requirement === "custom")
            ? data.requireText
            : undefined,
        totalPrice:
          pocket && !award && data.totalPrice !== undefined
            ? data.totalPrice * 1000
            : undefined,
        awards: pocketAwards,
        ...(!award
          ? {
              timing: {
                observedAt: ts,
                startsAt: ts - (data.elapsedSeconds ?? 0) * 1000,
                endsAt:
                  ts +
                  Math.max(
                    0,
                    (data.duration ?? 60) - (data.elapsedSeconds ?? 0),
                  ) *
                    1000,
                source: "start-duration" as const,
              },
            }
          : {}),
      };
      if (pocket)
        e.pocket = {
          lotId: activityId ?? serial,
          danmu: award
            ? (data.hitDanmu ?? start?.pocket?.danmu)
            : data.participationCommand,
          rpType: award ? start?.pocket?.rpType : (data.rpType ?? 1),
        };
      if (award) {
        sourceIds = start ? [start.id] : [];
        let people = records
          .filter(
            (r) =>
              r.round === currentRound &&
              (!participantStepId || r.stepId === participantStepId),
          )
          .filter((r) =>
            data.participantFilter === "command"
              ? r.events.some(
                  (x) =>
                    x.msgType === MsgType.Danmu &&
                    x.text === start?.lottery?.danmu,
                )
              : data.participantFilter === "gift"
                ? !!start?.lottery?.giftName &&
                  r.events.some(
                    (x) => !!x.gift && x.gift.name === start.lottery!.giftName,
                  )
                : true,
          )
          .flatMap((r) => (r.user ? [r.user] : []));
        people = people.filter((u) => allUsers.some((x) => x.uid === u.uid));
        if (data.winnerSource === "all") people = [...allUsers];
        if (data.uniqueWinners !== false)
          people = [...new Map(people.map((u) => [u.uid, u])).values()];
        if (data.excludePreviousWinners) {
          const previous = new Set(
            records
              .flatMap((r) => r.events.flatMap((x) => x.lottery?.winners ?? []))
              .map((u) => u.uid),
          );
          people = people.filter((u) => !previous.has(u.uid));
        }
        const n =
          data.winnerCountMode === "custom"
            ? (data.winnerCount ?? 1)
            : pocket
              ? prizeNames.length
              : e.lottery.awardNum;
        e.lottery.awardNum = n;
        e.lottery.winners = [];
        const visibleCount = data.partialWinners
          ? Math.min(n, data.receivedCount ?? n)
          : n;
        const prizes = [...prizeNames];
        for (let i = 0; i < visibleCount && people.length; i++) {
          const ix = integer(0, people.length - 1);
          e.lottery.winners.push({
            ...people[ix],
            awardName:
              pocket && prizeNames.length
                ? prizes.splice(
                    data.awardDistribution === "random"
                      ? integer(0, prizes.length - 1)
                      : 0,
                    1,
                  )[0]
                : e.lottery.awardName,
          });
          if (data.uniqueWinners !== false) people.splice(ix, 1);
        }
        e.user = e.lottery.winners[0]
          ? { ...e.lottery.winners[0], guardLevel: 0 }
          : undefined;
        if (pocket)
          e.lottery.awardName = [
            ...new Set(
              e.lottery.winners.map((w) => w.awardName).filter(Boolean),
            ),
          ].join("、");
      }
    } else if (type === "block") {
      e.msgType = MsgType.RoomBlock;
      e.roomBlock = {
        validPeriod:
          data.blockPeriod === "forever"
            ? "永久"
            : data.blockPeriod === "hour"
              ? "1小时"
              : data.blockPeriod === "day"
                ? "1天"
                : `${data.blockMinutes ?? 60}分钟`,
        expiresAt:
          data.blockPeriod === "forever"
            ? undefined
            : ts +
              (data.blockPeriod === "hour"
                ? 60
                : data.blockPeriod === "day"
                  ? 1440
                  : (data.blockMinutes ?? 60)) *
                60000,
      };
      e.text = "被禁言/封禁";
    } else if (type === "silentOn" || type === "silentOff") {
      e.msgType = MsgType.RoomSilent;
      e.text = type === "silentOn" ? "已开启房间禁言" : "已解除房间禁言";
      e.roomSilent = {
        action: type === "silentOn" ? "on" : "off",
        type: data.silentType ?? "all",
        level:
          data.silentType === "level" || data.silentType === "medal"
            ? data.minimumLevel
            : undefined,
        second:
          data.silentMinutes === -1
            ? -1
            : Math.floor(ts / 1000) + (data.silentMinutes ?? 0) * 60,
      };
    } else if (["adminAdd", "adminRemove", "adminList"].includes(type)) {
      e.msgType = MsgType.AdminChange;
      e.adminAction =
        type === "adminAdd"
          ? "appoint"
          : type === "adminRemove"
            ? "revoke"
            : "list";
      if (user && type !== "adminList") {
        user.isAdmin = type === "adminAdd";
        e.user = structuredClone(user);
      }
      e.text =
        type === "adminList"
          ? `房管名单更新（${Math.min(data.targetCount ?? allUsers.length, allUsers.length)} 人）`
          : type === "adminAdd"
            ? "被设为房管"
            : "房管被撤销";
      if (type === "adminList") {
        const targets = allUsers.slice(0, data.targetCount ?? allUsers.length);
        e.user = undefined;
        e.raw = { cmd: "ROOM_ADMINS", uids: targets.map((u) => u.uid) };
        for (const u of allUsers)
          u.isAdmin = targets.some((t) => t.uid === u.uid);
      }
    } else if (type === "roomChange") {
      if (data.roomVariants?.length) {
        const v = weighted(data.roomVariants, (x) => x.weight, random);
        if (v) {
          data.roomTitle = v.title;
          data.parentArea = v.parentArea;
          data.area = v.area;
        }
      }
      e.msgType = MsgType.RoomChange;
      e.stats = {
        roomTitle: data.roomTitle,
        roomParentArea: data.parentArea,
        roomArea: data.area,
        roomChangedAt: ts,
      };
      e.text = `标题改为「${data.roomTitle ?? ""}」/ 分区「${data.area ?? ""}」`;
    } else if (type === "liveStart" || type === "liveEnd") {
      e.msgType = type === "liveStart" ? MsgType.LiveStart : MsgType.LiveEnd;
      e.stats =
        type === "liveStart"
          ? {
              liveStartedAt: ts - (data.startedMinutesAgo ?? 0) * 60000,
              liveStatusChangedAt: ts,
            }
          : { liveEndedAt: ts, liveStatusChangedAt: ts };
      const ended = new Set(
        records.filter((r) => r.type === "liveEnd").flatMap((r) => r.sourceIds),
      );
      const source = choose(
        sourceEvents("liveStart").filter((x) => !ended.has(x.id)),
      );
      const start =
        type === "liveStart"
          ? ts - (data.startedMinutesAgo ?? 0) * 60000
          : source?.liveIdentity?.sourceLiveStartedAt;
      e.liveIdentity =
        type === "liveEnd" && source?.liveIdentity
          ? { ...source.liveIdentity }
          : { liveKey: id, sourceLiveStartedAt: start };
      e.text = type === "liveStart" ? "直播开始" : "直播结束";
      if (type === "liveStart") e.ts = start!;
      else sourceIds = source ? [source.id] : [];
    } else if (
      type === "warning" ||
      type === "cutOff" ||
      type === "lock" ||
      type === "audit" ||
      type === "coverAudit" ||
      type === "contentAudit"
    ) {
      e.msgType =
        type === "warning"
          ? MsgType.Warning
          : type === "cutOff"
            ? MsgType.CutOff
            : type === "lock"
              ? MsgType.RoomLock
              : MsgType.CoverAudit;
      e.text =
        (["coverAudit", "contentAudit"].includes(type)
          ? undefined
          : data.reason?.trim() || data.text?.trim() || undefined) ??
        (type === "warning"
          ? "直播间被超管警告"
          : type === "cutOff"
            ? "直播间被超管切断"
            : type === "lock"
              ? "直播间被封禁"
              : type === "contentAudit" || data.auditType === "content"
                ? "直播间内容审核状态发生变化"
                : "直播封面状态发生变化");
      if (["audit", "coverAudit", "contentAudit"].includes(type))
        e.raw = {
          cmd:
            type === "contentAudit" || data.auditType === "content"
              ? "ROOM_CONTENT_AUDIT_REPORT"
              : "COVER_AUDIT_STATUS_CHANGED",
          data: { room_id: DEBUG_ROOM_ID },
        };
      if (["warning", "cutOff", "lock"].includes(type))
        e.raw = {
          cmd:
            type === "warning"
              ? "WARNING"
              : type === "cutOff"
                ? "CUT_OFF"
                : "ROOM_LOCK",
          msg: e.text,
          ...(type === "lock" && data.lockExpiry !== "missing"
            ? {
                expire: Math.floor(
                  (ts + (data.lockMinutes ?? 60) * 60000) / 1000,
                ),
              }
            : {}),
        };
      if (type === "lock" && data.lockExpiry !== "missing")
        e.roomLock = {
          endsAt: ts + (data.lockMinutes ?? 60) * 60000,
          source: "expire",
        };
    } else {
      const key =
        type === "watched"
          ? "watched"
          : type === "online"
            ? "online"
            : type === "rankCount"
              ? "rankCount"
              : type === "likes"
                ? "likes"
                : type === "fans"
                  ? "fans"
                  : "fansClub";
      const cursor = cursors.get(config.id) ?? 0;
      cursors.set(config.id, cursor + 1);
      const value =
        data.statsMode === "range"
          ? integer(data.minimum ?? 0, data.maximum ?? 100)
          : data.statsMode === "increment"
            ? (data.start ?? 0) + cursor * (data.increment ?? 1)
            : (data.value ?? 0);
      e.msgType =
        type === "watched"
          ? MsgType.WatchedChange
          : type === "online" || type === "rankCount"
            ? MsgType.OnlineRank
            : type === "likes"
              ? MsgType.LikeUpdate
              : MsgType.FansUpdate;
      e.stats = {
        [key]: value,
        ...(key === "fans" && data.includeFansClub
          ? { fansClub: data.fansClubCount ?? 0, fansClubUpdatedAt: ts }
          : {}),
        ...(key !== "fans" ? { [`${key}UpdatedAt`]: ts } : {}),
        ...(type === "online"
          ? { onlineText: data.displayText }
          : type === "rankCount"
            ? { rankCountText: data.displayText }
            : {}),
      };
    }
    const events = [e];
    if (
      ["adminAdd", "adminRemove", "block"].includes(type) &&
      (data.targetCount ?? 1) > 1
    ) {
      const targets = [
        ...(user ? [user] : []),
        ...allUsers.filter((u) => u.uid !== user?.uid),
      ].slice(0, data.targetCount);
      events.length = 0;
      for (const [i, target] of targets.entries()) {
        if (type !== "block") target.isAdmin = type === "adminAdd";
        events.push({
          ...structuredClone(e),
          id: `${id}-target-${i}`,
          dedupe: `${id}-target-${i}`,
          user: structuredClone(target),
        });
      }
    }
    if (e.gift && data.combo) {
      const count = Math.max(1, data.comboCount ?? 1),
        base = structuredClone(e.gift);
      e.comboId = `${id}-combo`;
      events.length = 0;
      for (let i = 1; i <= count; i++) {
        const blind = !!base.blindGiftName;
        if (data.comboMode !== "update")
          events.push({
            ...structuredClone(e),
            comboId: blind ? `${id}-combo-${i}` : e.comboId,
            id: `${id}-${i}`,
            dedupe: `${id}-${i}`,
          });
        if (data.comboMode !== "sends" && (blind || i === count))
          events.push({
            ...structuredClone(e),
            comboId: blind ? `${id}-combo-${i}` : e.comboId,
            id: `${id}-update-${i}`,
            dedupe: `${id}-update-${i}`,
            isComboUpdate: true,
            comboFinalized: i === count,
            gift: {
              ...base,
              count: base.count * (blind ? 1 : i),
              total: base.total * (blind ? 1 : i),
              totalRmb: (base.totalRmb ?? 0) * (blind ? 1 : i),
              paymentRmb: (base.paymentRmb ?? 0) * (blind ? 1 : i),
              ...(blind
                ? {
                    blindGiftName: undefined,
                    blindGiftId: undefined,
                    blindPriceRmb: undefined,
                    blindHitPriceRmb: undefined,
                  }
                : {}),
            },
          });
      }
    }
    if (e.gift?.blindGiftName) {
      const blindEvents: DanmakuEvent[] = [];
      const rounds = data.combo ? Math.max(1, data.comboCount ?? 1) : 1;
      for (let round = 0; round < rounds; round++)
        for (let box = 0; box < Math.max(1, data.boxes ?? 1); box++) {
          const g = weighted(data.gifts ?? [], (g) => g.weight, random)!;
          const gift = {
            ...e.gift,
            webp: undefined,
            gif: undefined,
            effect: undefined,
            effectId: undefined,
            hasImagedGift: undefined,
            ...g.resources,
            id: g.giftId,
            name: g.name,
            icon: g.icon ?? g.resources?.icon,
            count: 1,
            price: g.price * 1000,
            total: g.price * 1000,
            priceRmb: g.price,
            totalRmb: g.price,
            paymentRmb: data.blindPrice ?? 0,
            blindHitPriceRmb: g.price,
          };
          const itemId = `${id}-box-${round}-${box}`,
            comboId = `${itemId}-combo`;
          const send = {
            ...structuredClone(e),
            id: itemId,
            dedupe: itemId,
            comboId,
            gift,
          };
          if (!data.combo || data.comboMode !== "update")
            blindEvents.push(send);
          if (data.combo && data.comboMode !== "sends")
            blindEvents.push({
              ...send,
              id: `${itemId}-update`,
              dedupe: `${itemId}-update`,
              isComboUpdate: true,
              comboFinalized: round === rounds - 1,
              gift: {
                ...gift,
                blindGiftId: undefined,
                blindGiftName: undefined,
                blindPriceRmb: undefined,
                blindHitPriceRmb: undefined,
              },
            });
        }
      events.splice(0, events.length, ...blindEvents);
    }
    if (data.duplicate) {
      const originals = [...events];
      for (let i = 1; i < (data.duplicateCount ?? 2); i++)
        events.push(...originals.map((x) => structuredClone(x)));
    }
    return {
      events,
      sourceIds,
      gap: data.combo ? (data.comboInterval ?? 200) : 0,
      data,
    };
  }
  return { viewers, create };
}
