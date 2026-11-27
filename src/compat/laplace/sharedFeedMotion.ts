export interface SharedFeedMotionState { tail: readonly string[]; arrivals: number[] }

/** 限速只需最近七次到达，无需为全部历史事件保存速率索引。 */
export function advanceSharedFeedMotion(previous: SharedFeedMotionState | null, tail: readonly string[], now: number): SharedFeedMotionState {
  const seen = new Set(previous?.tail || tail);
  const arrivals = (previous?.arrivals || []).filter(time => time > now - 1000);
  for (const id of tail) if (!seen.has(id)) { arrivals.push(now); seen.add(id); }
  return { tail, arrivals: arrivals.slice(-7) };
}
