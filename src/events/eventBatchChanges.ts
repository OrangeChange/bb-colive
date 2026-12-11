import type { DanmakuEvent } from '../protocol/types.ts';

type Revision = { clock: { value: number; replacements: Map<number, number> }; value: number };
const revisions = new WeakMap<DanmakuEvent[], Revision>();

/** 同会话的行替换版本不持有历史数组，允许显示端跨批次消费。 */
export function recordEventBatch(previous: DanmakuEvent[], next: DanmakuEvent[], replaced: Iterable<number>): void {
  if (previous === next) return;
  let before = revisions.get(previous);
  if (!before || before.value !== before.clock.value || next.length < previous.length) {
    before = { clock: { value: 0, replacements: new Map() }, value: 0 };
    revisions.set(previous, before);
  }
  const clock = before.clock;
  const value = ++clock.value;
  for (const index of replaced) clock.replacements.set(index, value);
  revisions.set(next, { clock, value });
}

export function changedEventIndices(previous: DanmakuEvent[], next: DanmakuEvent[]): number[] {
  if (previous === next) return [];
  const before = revisions.get(previous), after = revisions.get(next);
  if (before && after && before.clock === after.clock && after.value === after.clock.value) {
    return [...after.clock.replacements].filter(([index, version]) => index < previous.length && version > before.value).map(([index]) => index);
  }
  const changed: number[] = [];
  for (let index = 0; index < Math.min(previous.length, next.length); index++) {
    if (previous[index] !== next[index]) changed.push(index);
  }
  return changed;
}
