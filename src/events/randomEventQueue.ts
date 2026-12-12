import { MsgType, type DanmakuEvent } from "../protocol/types.ts";
import type { EventArrangement } from "./eventArrangement.ts";

export function isPriorityEvent(event: DanmakuEvent) {
  return event.msgType === MsgType.SuperChat || event.msgType === MsgType.GuardBuy ||
    (event.msgType === MsgType.Gift && !!event.gift && !event.gift.isFree && event.gift.coinType !== "silver");
}

// 同屏和等候各保留一份容量。超出时先舍弃较早的普通事件，保留原有时序。
export function retainEvents<T extends DanmakuEvent & { receivedAt?: number }>(events: T[], capacity: number, layout: EventArrangement | undefined, now: number) {
  if (layout?.mode !== "random") return events.slice(-capacity);
  const size = Math.max(capacity, layout.limit * 2);
  if (events.length <= size) return events;
  const cutoff = now - layout.seconds * 1500;
  const paid = events.filter(event => isPriorityEvent(event) && (event.receivedAt ?? event.ts) >= cutoff);
  const keep = new Set(paid.slice(-size));
  for (let i = events.length - 1; i >= 0 && keep.size < size; i--) keep.add(events[i]);
  return events.filter(event => keep.has(event));
}
