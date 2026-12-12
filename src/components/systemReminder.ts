import { formatRoomLockExpiry } from '../protocol/roomLock.ts';
import { MsgType, MsgTypeName, type DanmakuEvent } from "../protocol/types.ts";

/** 由独立提醒模块收束的系统事件；不再混入互动信息流。 */
export const SYSTEM_REMINDER_TYPES = new Set<MsgType>([
  MsgType.RoomBlock,
  MsgType.RoomSilent,
  MsgType.AdminChange,
  MsgType.RoomChange,
  MsgType.LiveStart,
  MsgType.LiveEnd,
  MsgType.Warning,
  MsgType.CutOff,
  MsgType.RoomLock,
]);

export const URGENT_SYSTEM_TYPES = new Set<MsgType>([
  MsgType.Warning,
  MsgType.CutOff,
  MsgType.RoomLock,
]);

export function isSystemReminderEvent(event: DanmakuEvent): boolean {
  return SYSTEM_REMINDER_TYPES.has(event.msgType);
}

const remindersByBatch = new WeakMap<readonly DanmakuEvent[], DanmakuEvent[]>();

export function getSystemReminderEvents(events: readonly DanmakuEvent[]): DanmakuEvent[] {
  return remindersByBatch.get(events) ?? events.filter(isSystemReminderEvent);
}

export function recordSystemReminderBatch(previous: DanmakuEvent[], next: DanmakuEvent[], replaced: Iterable<number>) {
  if (previous === next) return;
  for (const index of replaced) {
    if (index < previous.length && (isSystemReminderEvent(previous[index]) || isSystemReminderEvent(next[index]))) {
      remindersByBatch.set(next, next.filter(isSystemReminderEvent));
      return;
    }
  }
  const reminders = getSystemReminderEvents(previous);
  const added = next.slice(previous.length).filter(isSystemReminderEvent);
  remindersByBatch.set(next, added.length ? reminders.concat(added) : reminders);
}

function stripSystemPrefix(text: string): string {
  return text.replace(/^\s*\[系统\]\s*[:：]\s*/, "").trim();
}

/** 原生事件行与系统提醒共用内容；缺少的范围、原因和期限不补写。 */
export function getSystemMessage(event: DanmakuEvent, copy: (text:string)=>string = text=>text): { title: string; detail?: string; expiry?: string; user?: boolean } {
  const text = stripSystemPrefix(event.text ?? "");
  switch (event.msgType) {
    case MsgType.RoomBlock:
      return { title: [copy("被禁言"), event.roomBlock?.validPeriod?.trim() ? copy(event.roomBlock.validPeriod.trim()) : undefined].filter(Boolean).join(" "), user: true };
    case MsgType.RoomSilent: {
      const info = event.roomSilent;
      const off = info?.action === "off" || text === "ROOM_SILENT_OFF";
      const title = off ? copy("已解除房间禁言") : copy("已开启房间禁言");
      if (off) return { title };
      const explicit = text.match(/^(.+开启了禁言)\r?\n范围[：:]\s*(.+)$/);
      if (explicit) return { title: copy(explicit[1]), detail: `${copy("范围：")}${copy(explicit[2])}` };
      const level = info?.level;
      const scope = info?.type === "all" ? copy("全体用户")
        : info?.type === "level" && level != null ? copy("用户等级低于 {level} 级的用户").replace(/\{level\}/g,String(level))
        : info?.type === "medal" && level != null ? copy("粉丝勋章等级低于 {level} 级的用户").replace(/\{level\}/g,String(level))
        : info?.type === "member" ? copy("会员限制") : "";
      const expiry = info?.second === -1 ? copy("长期有效")
        : info?.second && info.second > 0 ? `${copy("截至")} ${new Date(info.second * 1000).toLocaleString("zh-CN", { hour12: false })}` : "";
      return { title, detail: [scope ? `${copy("范围：")}${scope}` : (!text.startsWith("ROOM_SILENT_") && text !== (off?"已解除房间禁言":"已开启房间禁言") ? text : ""), expiry].filter(Boolean).join("；") || undefined };
    }
    case MsgType.AdminChange: {
      const list=text.match(/^房管名单(?:已)?更新(?:（|，共\s*)(\d+)\s*人）?$/);
      if(list)return {title:copy('房管名单已更新，共 {count} 人').replace(/\{count\}/g,list[1]),user:false};
      return {title:copy(text==='被设为房管'?'已被设为房管':text==='房管被撤销'?'的房管身份已被撤销':text),user:Boolean(event.user)};
    }
    case MsgType.LiveStart: return { title: copy("直播开始") };
    case MsgType.LiveEnd: return { title: copy("直播结束") };
    case MsgType.RoomLock:
      return { title: copy("直播间被封禁"), detail: text && text !== "直播间被封禁" ? text : undefined,
        expiry: event.roomLock?.endsAt ? `${copy("解禁时间：")}${formatRoomLockExpiry(event.roomLock.endsAt,copy)}` : copy("解禁时间未提供") };
    case MsgType.Warning:
    case MsgType.CutOff: {
      const action = event.msgType === MsgType.Warning ? "被警告" : "被切断";
      const title = copy(`直播间${action}`);
      return { title, detail: text && text !== `直播间${action}` && !["直播间被超管警告", "直播间被超管切断"].includes(text) ? text : undefined };
    }
    case MsgType.RoomChange: {
      const title = event.stats?.roomTitle;
      const area = [event.stats?.roomParentArea, event.stats?.roomArea].filter(Boolean).filter((v, i, list) => list.indexOf(v) === i).join(" - ");
      return { title: title ? `${copy("直播间标题更新：")}${title}` : area ? copy("直播间分区更新") : text ? copy(text) : copy("直播间信息已更新"), detail: area ? `${copy("分区：")}${area}` : undefined };
    }
    default: return { title: text || MsgTypeName[event.msgType] || "系统提醒" };
  }
}

export function formatSystemReminderText(event: DanmakuEvent, copy: (text:string)=>string = text=>text): string {
  const message = getSystemMessage(event,copy);
  const name = message.user && event.user ? event.user.uname?.trim() || `UID ${event.user.uid}` : "";
  return [name ? `${name} ${message.title}` : message.title, message.detail, message.expiry].filter(Boolean).join("\n");
}

export function isUrgentSystemEvent(event: DanmakuEvent): boolean {
  return URGENT_SYSTEM_TYPES.has(event.msgType);
}

export function getLatestUrgentSystemEvent(events: readonly DanmakuEvent[]): DanmakuEvent | null {
  let latestStart = -Infinity;
  let latest: DanmakuEvent | null = null;
  let locked: DanmakuEvent | null = null;
  for (const event of getSystemReminderEvents(events)) {
    if (event.msgType === MsgType.LiveStart) latestStart = Math.max(latestStart, event.ts);
    if (isUrgentSystemEvent(event) && (!latest || event.ts >= latest.ts)) latest = event;
    if (event.msgType === MsgType.RoomLock && (!locked || event.ts >= locked.ts)) locked = event;
  }
  if (locked && locked.ts > latestStart) return locked;
  return latest && latest.ts > latestStart ? latest : null;
}
