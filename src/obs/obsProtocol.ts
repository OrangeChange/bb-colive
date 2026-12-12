import type { ObsThemeSnapshot } from "./nativeObsTheme.ts";
import type { DanmakuEvent, ConnState } from "../protocol/types.ts";
import type { EventWindowPreferences } from "../windows/eventWindowPreferences.ts";
import type { StickyEventCard } from "../windows/stickyEventModel.ts";
import type { LaplaceStateUpdate } from "../protocol/laplaceCompatibility.ts";
export interface ObsQuery {
  config?: string;
  theme?: string;
  room?: string;
  preview?: string;
  draft?: string;
  kind?: string;
  mode?: string;
}
export interface ObsWireState {
  translation?: import("../translation/store.ts").TranslationState;
  giftEffectSession?: string;
  giftEffectSequence?: number;
  sampleAt?: number;
  userNicknames?: Record<string, string>;
  type: "state";
  identity: string;
  sequence: number;
  snapshot: ObsThemeSnapshot;
  events: DanmakuEvent[];
  immediateRemovalKeys?: string[];
  animatedRemovalKeys?: string[];
  sticky: StickyEventCard[];
  preferences: EventWindowPreferences;
  arrangement?: import("../events/eventArrangement.ts").EventArrangement;
  scheme: "light" | "dark";
  outputScheme?: "follow" | "light" | "dark";
  palette?: import("../theme.ts").Palette;
  customColor?: string;
  connection: ConnState;
  roomUpdates: LaplaceStateUpdate[];
}
export interface ObsWireGiftEffect {
  type: "gift-effect";
  session: string;
  sequence: number;
  notice: import("../windows/giftEffectBus.ts").GiftEffectNotice;
}
export type ObsMessage =
  ObsWireState | ObsDelta | ObsWireGiftEffect | { type: "status"; message: string };

export function sameObsValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => Object.prototype.hasOwnProperty.call(right, key) && sameObsValue(left[key], right[key]));
}

type Fields = Omit<ObsWireState, 'type' | 'identity' | 'sequence' | 'events' | 'snapshot'>;
export interface ObsDelta {
  type: 'delta';
  identity: string;
  sequence: number;
  changes: Partial<Fields>;
  // 数字引用上一帧中的行，事件对象表示新增或变化的行。
  rows?: (number | DanmakuEvent)[];
}

export function diffObsState(previous: ObsWireState, current: ObsWireState): ObsDelta | null {
  const { type, identity, sequence, events, snapshot, ...fields } = current;
  const changes: Partial<Fields> = {};
  for (const key of Object.keys(fields) as (keyof Fields)[]) {
    if (!sameObsValue(previous[key], fields[key])) Object.assign(changes, { [key]: fields[key] });
  }
  const prior = new Map(previous.events.map((event, index) => [event.reactKey ?? event.id, index]));
  const rows = events.map(event => {
    const index = prior.get(event.reactKey ?? event.id);
    return index !== undefined && sameObsValue(previous.events[index], event) ? index : event;
  });
  const changed = rows.length !== previous.events.length || rows.some((row, index) => row !== index);
  if (!changed && !Object.keys(changes).length) return null;
  return { type: 'delta', identity, sequence, changes, rows: changed ? rows : undefined };
}

export function applyObsDelta(previous: ObsWireState | undefined, delta: ObsDelta): ObsWireState | undefined {
  if (!previous || previous.identity !== delta.identity || previous.sequence + 1 !== delta.sequence) return;
  const events = delta.rows?.map(row => typeof row === 'number' ? previous.events[row] : row) ?? previous.events;
  return { ...previous, ...delta.changes, events, sequence: delta.sequence };
}
