import { MsgType, type DanmakuEvent, type DanmakuUser, type GiftInfo } from "../protocol/types.ts";
import { resolveReplyMention } from "../events/replyMentions.ts";
import type { ArchiveProjectedEvent } from "./archiveProjection.ts";
import type {
  ArchiveEventQuery,
  ArchiveEventRecord,
  ArchiveSortDirection,
  ArchiveRepositoryContract,
  ArchiveSessionQuery,
  ArchiveSessionSummary,
} from "./archiveTypes.ts";
import type {
  ArchiveDataExportCategory,
  ArchiveDataExportCollectionOptions,
  ArchiveDataExportCommonRow,
  ArchiveDataExportItem,
  ArchiveDataExportRow,
  ArchiveDataExportScope,
  ArchiveDataExportStats,
  ArchiveDataExportSummaryKey,
  ArchiveDataExportSummaryBlock,
} from "./archiveDataExportTypes.ts";

const CATEGORY_KEYS: ArchiveDataExportCategory[] = ["danmaku", "interaction", "gift", "superchat", "guard"];
const PAGE_SIZE = 500;
const SESSION_PAGE_SIZE = 100;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("导出已取消", "AbortError");
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function guardName(level: unknown): "舰长" | "提督" | "总督" | null {
  return level === 1 ? "舰长" : level === 2 ? "提督" : level === 3 ? "总督" : null;
}

function currentRoomMedal(user?: DanmakuUser): string | null {
  const medal = user?.medal;
  if (!medal || medal.isCurrentRoom !== true || !medal.name) return null;
  return `${medal.name} ${medal.level}`;
}

function commonRow(projected: ArchiveProjectedEvent, guardLevel?: number): ArchiveDataExportCommonRow {
  const user = projected.event.user;
  return {
    "场次ID": projected.sessionId,
    "事件时间": formatDateTime(projected.eventTs),
    "用户UID": user?.uid ?? projected.record.userUid ?? null,
    "用户名": user?.uname ?? projected.record.userName ?? null,
    "粉丝牌": currentRoomMedal(user),
    "荣耀等级": finite(user?.wealthLevel),
    "大航海身份": guardName(guardLevel ?? user?.guardLevel),
  };
}

function danmakuText(event: DanmakuEvent): string {
  const text = event.text ?? "";
  const resolution = resolveReplyMention(text, event.replyTo);
  if (!resolution || !event.replyTo || !resolution.prepend) return text;
  return `${resolution.label} ${text}`;
}

function giftPayment(gift: GiftInfo): number | null {
  if (gift.isFree === true || gift.coinType === "silver") return 0;
  const payment = finite((gift as GiftInfo & { paymentRmb?: number }).paymentRmb);
  return payment === null ? null : roundMoney(payment);
}

function giftRow(projected: ArchiveProjectedEvent, kind: "普通礼物" | "盲盒"): ArchiveDataExportRow {
  const gift = projected.event.gift!;
  const count = finite(gift.count);
  const hitValue = kind === "盲盒" ? finite(gift.blindHitPriceRmb) : finite(gift.priceRmb);
  const value = hitValue === null || count === null ? null : roundMoney(hitValue * count);
  const payment = kind === "盲盒"
    ? giftPayment(gift)
    : giftPayment(gift);
  return {
    ...commonRow(projected),
    "礼物类型": kind,
    "礼物名称": gift.name || null,
    "数量": count,
    "礼物价值": value,
    "实际支付金额": payment,
    "盲盒名称": kind === "盲盒" ? gift.blindGiftName ?? null : null,
  };
}

export function classifyArchiveExportEvent(event: DanmakuEvent): ArchiveDataExportCategory | null {
  switch (event.msgType) {
    case MsgType.Danmu: return "danmaku";
    case MsgType.Interact: return "interaction";
    case MsgType.Gift: return event.gift?.blindGiftName ? "gift" : "gift";
    case MsgType.RedPocketStart: return "gift";
    case MsgType.SuperChat: return "superchat";
    case MsgType.GuardBuy: return "guard";
    default: return null;
  }
}

export function projectArchiveDataEvent(projected: ArchiveProjectedEvent): ArchiveDataExportItem | null {
  const { event } = projected;
  const category = classifyArchiveExportEvent(event);
  if (!category) return null;

  let row: ArchiveDataExportRow;
  if (category === "danmaku") {
    row = { ...commonRow(projected), "内容": danmakuText(event) };
  } else if (category === "interaction") {
    row = { ...commonRow(projected), "内容": event.text ?? "" };
  } else if (category === "superchat") {
    row = { ...commonRow(projected), "内容": event.sc?.message ?? event.text ?? "", "金额": finite(event.sc?.price) };
  } else if (category === "guard") {
    row = {
      ...commonRow(projected, event.guard?.level),
      "动作": event.guard?.action ?? null,
      "时长": event.guard ? `${event.guard.count}${event.guard.unit ?? ""}` : null,
      "金额": finite(event.guard?.priceRmb),
    };
  } else if (event.msgType === MsgType.RedPocketStart) {
    row = {
      ...commonRow(projected),
      "礼物类型": "红包",
      "礼物名称": null,
      "数量": null,
      "礼物价值": null,
      "实际支付金额": finite(event.lottery?.totalPrice) === null ? null : roundMoney((event.lottery?.totalPrice as number) / 1000),
      "盲盒名称": null,
    };
  } else {
    row = giftRow(projected, event.gift?.blindGiftName ? "盲盒" : "普通礼物");
  }

  return {
    category,
    sessionId: projected.sessionId,
    eventTs: projected.eventTs,
    ordinal: projected.ordinal,
    eventKey: projected.eventKey,
    row,
  };
}

export function projectArchiveDataEvents(projectedRows: readonly ArchiveProjectedEvent[]): ArchiveDataExportItem[] {
  return projectedRows.flatMap((row) => {
    const item = projectArchiveDataEvent(row);
    return item ? [item] : [];
  });
}

function emptyStats(): ArchiveDataExportStats {
  return { eventCount: 0, uniqueUserCount: 0, quantity: null, value: null, amount: null };
}

function summarizeRowGroup(rows: readonly ArchiveDataExportItem[]): ArchiveDataExportStats {
  const users = new Set(rows.map((item) => item.row["用户UID"]).filter((uid): uid is string => typeof uid === "string" && uid.length > 0));
  const quantities = rows.map((item) => finite(item.row["数量"]));
  const values = rows.map((item) => finite(item.row["礼物价值"]));
  const amounts = rows.map((item) => finite(item.row["实际支付金额"] ?? item.row["金额"]));
  let quantity = 0;
  for (const value of quantities) quantity += value ?? 0;
  return {
    eventCount: rows.length,
    uniqueUserCount: users.size,
    quantity: quantities.some((value) => value !== null) ? roundMoney(quantity) : null,
    value: values.some((value) => value !== null) && values.every((value) => value !== null)
      ? roundMoney((values as number[]).reduce((sum, value) => sum + value, 0))
      : null,
    amount: amounts.some((value) => value !== null) && amounts.every((value) => value !== null)
      ? roundMoney((amounts as number[]).reduce((sum, value) => sum + value, 0))
      : null,
  };
}

function summarizeRows(rows: readonly ArchiveDataExportItem[]): Record<ArchiveDataExportSummaryKey, ArchiveDataExportStats> {
  const stats = Object.fromEntries([
    "danmaku", "interaction", "normalGift", "blindGift", "redPocket", "superchat", "guard", "captain", "admiral", "viceroy",
  ].map((key) => [key, emptyStats()])) as Record<ArchiveDataExportSummaryKey, ArchiveDataExportStats>;
  for (const category of ["danmaku", "interaction", "superchat", "guard"] as const) {
    const categoryRows = rows.filter((item) => item.category === category);
    stats[category] = summarizeRowGroup(categoryRows);
  }
  stats.normalGift = summarizeRowGroup(rows.filter((item) => item.category === "gift" && item.row["礼物类型"] === "普通礼物"));
  stats.blindGift = summarizeRowGroup(rows.filter((item) => item.category === "gift" && item.row["礼物类型"] === "盲盒"));
  stats.redPocket = summarizeRowGroup(rows.filter((item) => item.category === "gift" && item.row["礼物类型"] === "红包"));
  for (const [key, level] of [["captain", 1], ["admiral", 2], ["viceroy", 3]] as const) {
    const guardRows = rows.filter((item) => item.category === "guard" && item.row["大航海身份"] === guardName(level));
    stats[key] = summarizeRowGroup(guardRows);
  }
  return stats;
}

export function buildArchiveDataSummary(
  sessions: readonly ArchiveSessionSummary[],
  rows: readonly ArchiveDataExportItem[],
): ArchiveDataExportSummaryBlock[] {
  const groups = new Map<string, ArchiveDataExportItem[]>();
  for (const row of rows) {
    const group = groups.get(row.sessionId) ?? [];
    group.push(row);
    groups.set(row.sessionId, group);
  }
  return sessions.map((session) => {
    const group = groups.get(session.sessionId) ?? [];
    return { session, stats: summarizeRows(group), exportedEventCount: group.length };
  });
}

async function readSessions(repository: ArchiveRepositoryContract, scope: ArchiveDataExportScope, signal?: AbortSignal): Promise<ArchiveSessionSummary[]> {
  if (scope.kind === "session") {
    const session = await repository.getSession(scope.sessionId);
    if (!session) throw new Error("场次不存在");
    return [session];
  }
  if (scope.kind === "sessions") {
    const sessions: ArchiveSessionSummary[] = [];
    for (const id of new Set(scope.sessionIds)) {
      throwIfAborted(signal);
      const session = await repository.getSession(id);
      if (session) sessions.push(session);
    }
    return sessions;
  }
  const baseQuery: ArchiveSessionQuery = scope.kind === "owner"
    ? { ...(scope.sessionQuery ?? {}), ownerId: scope.ownerId }
    : {};
  const sessions: ArchiveSessionSummary[] = [];
  let offset = 0;
  while (true) {
    throwIfAborted(signal);
    const page = await repository.listSessions({ ...baseQuery, limit: SESSION_PAGE_SIZE, offset });
    sessions.push(...page);
    if (page.length < SESSION_PAGE_SIZE) break;
    offset += page.length;
  }
  return sessions;
}

export async function readArchiveDataExportPages(
  repository: ArchiveRepositoryContract,
  scope: ArchiveDataExportScope,
  onPage: (records: ArchiveEventRecord[], completedSession: ArchiveSessionSummary | null) => Promise<void>,
  options: ArchiveDataExportCollectionOptions = {},
): Promise<void> {
  const sessions = await readSessions(repository, scope, options.signal);
  for (const [index, session] of sessions.entries()) {
    const sessionId = session.sessionId;
    let cursor: string | null = null;
    let eventCount = 0;
    do {
      throwIfAborted(options.signal);
      const query: ArchiveEventQuery = { sessionId, filters: scope.filters, direction: "asc", cursor, limit: PAGE_SIZE };
      const page = await repository.queryEvents(query);
      throwIfAborted(options.signal);
      cursor = page.nextCursor;
      await onPage(page.items, cursor === null ? session : null);
      eventCount += page.items.length;
      options.onProgress?.({ phase: "events", completed: eventCount, total: page.totalCount ?? eventCount, sessionId, eventCount });
    } while (cursor !== null);
    options.onProgress?.({ phase: "sessions", completed: index + 1, total: sessions.length, sessionId, eventCount });
  }
}

export function buildArchiveDataBundle(
  sessions: ArchiveSessionSummary[],
  items: ArchiveDataExportItem[],
  direction: ArchiveSortDirection,
) {
  const summary = buildArchiveDataSummary(sessions, items);
  items.sort((a, b) => a.eventTs - b.eventTs || a.ordinal - b.ordinal || a.eventKey.localeCompare(b.eventKey));
  if (direction === "desc") items.reverse();
  const rowsByCategory = Object.fromEntries(CATEGORY_KEYS.map((category) => [category, [] as ArchiveDataExportRow[]])) as Record<ArchiveDataExportCategory, ArchiveDataExportRow[]>;
  for (const item of items) rowsByCategory[item.category].push(item.row);
  return { sessions, items, rowsByCategory, summary };
}
