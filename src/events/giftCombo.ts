import type { DanmakuEvent } from "../protocol/types.ts";

export function giftBatchId(value: unknown): string | undefined {
  return typeof value === "string" && value.startsWith("batch:gift:combo_id:") ? value : undefined;
}

export function giftComboId(event: DanmakuEvent): string | undefined {
  if (event.comboId) return event.comboId;
  // Older V2 archives kept the batch only in the event ID.
  if (!event.gift?.blindGiftName && typeof event.id === "string" && event.id.startsWith("gift-v2:")) {
    return giftBatchId(event.id.slice(8));
  }
}

export function resolveGiftCombo(event: DanmakuEvent, has: (key: string) => boolean) {
  const id = giftComboId(event);
  if (!id || !event.isComboUpdate) return id;
  // Legacy summaries lack batch_combo_id. The batch clock trails the combo clock by up to 5 ms in close pairs.
  const match = /^(gift:combo_id:\d+:\d+:\d+:)(\d{10})\.(\d{4})$/.exec(id);
  if (!match || has(id)) return id;
  const start = Number(match[2] + match[3]);
  let found: string | undefined;
  for (let tick = start; tick <= start + 50; tick++) {
    const time = String(tick);
    const candidate = `batch:${match[1]}${time.slice(0, -4)}.${time.slice(-4)}`;
    if (!has(candidate)) continue;
    if (found) return id;
    found = candidate;
  }
  return found ?? id;
}
