import type { LiveReplay, ReplayPage } from "../liveControl/types.ts";

export interface RecordedSession {
  id: string;
  roomId: number;
  liveKey: string | null;
  start: number | null;
  end: number | null;
  title: string | null;
  latest: string | null;
  cover: string | null;
}
export type ReplayCorrection = { row: RecordedSession; title: string; cover: string | null };
type Replay = Pick<LiveReplay, "roomId" | "liveKey" | "startTime" | "endTime" | "title" | "coverUrl">;

export function matchReplays(rows: RecordedSession[], items: Replay[]) {
  const changes: ReplayCorrection[] = [];
  let ambiguous = 0, renamed = 0, unmatched = 0, matched = 0;
  for (const [rowIndex, row] of rows.entries()) {
    const candidates = items.filter(item => item.roomId === row.roomId &&
      ((row.liveKey && item.liveKey === row.liveKey) || item.startTime * 1000 === row.start));
    if (!candidates.length) { unmatched++; continue; }
    const item = candidates[0];
    const title = typeof item.title === "string" && item.title.trim();
    if (candidates.length !== 1 || !title || !(item.startTime > 0 && item.endTime > item.startTime)
      || (row.liveKey && (row.liveKey !== item.liveKey || ["null", "undefined", "0"].includes(row.liveKey)))
      || (row.start != null && row.start !== item.startTime * 1000)
      || (row.end != null && Math.abs(row.end - item.endTime * 1000) > 60_000)
      || rows.some((other, index) => index !== rowIndex && other.roomId === row.roomId &&
        (other.start === item.startTime * 1000 || (other.liveKey && other.liveKey === item.liveKey)))) {
      ambiguous++;
      continue;
    }
    if (row.latest && row.latest !== row.title) { renamed++; continue; }
    matched++;
    const cover = typeof item.coverUrl === "string" && /^https:\/\/[\w.-]+\.hdslb\.com\//i.test(item.coverUrl)
      ? item.coverUrl : row.cover;
    if (title !== row.title || cover !== row.cover) changes.push({ row, title, cover });
  }
  return { changes, matched, ambiguous, renamed, unmatched };
}

export async function collectReplays(roomId: number, load: (page: number) => Promise<ReplayPage>, current: () => boolean) {
  const items: Replay[] = [];
  const seen = new Set<string>();
  for (let page = 1; current(); page++) {
    const result = await load(page);
    if (!current()) return;
    for (const item of result.items) {
      if (item.roomId !== roomId || seen.has(item.id)) throw Error("inconsistent-replay-page");
      seen.add(item.id);
      const { liveKey, startTime, endTime, title, coverUrl } = item;
      items.push({ roomId, liveKey, startTime, endTime, title, coverUrl });
    }
    if (items.length >= result.total && (result.total > 0 || result.items.length < 30)) return items;
    if (!result.items.length) throw Error("incomplete-replay-page");
  }
}
