import type { ReplayPage } from "../liveControl/types.ts";
import type { Session } from "../protocol";
import { useSession } from "../stores/session";
import { recordArchiveDiagnostic } from "./archiveDiagnostics.ts";
import { getArchiveRepository, notifyArchiveRevision } from "./archiveRuntime.ts";
import { collectReplays, matchReplays } from "./replayMetadata.ts";

export async function syncReplayMetadata(session: Pick<Session, "mid" | "cookie">, page?: ReplayPage) {
  const current = () => {
    const active = useSession.getState().session;
    return active?.mid === session.mid && active.cookie === session.cookie;
  };
  const source = page ? "replay-list" : "history";
  const marker = "bb-colive-replay-metadata-v1:" + session.mid;
  const action = "archive-replay-metadata";
  let reason = "read";
  try {
    if (!current() || (!page && localStorage.getItem(marker))) return;
    if (page && !page.items.length) return;
    const repository = await getArchiveRepository();
    const rows = await repository.replayCandidates(page?.items[0]?.roomId);
    if (!current()) return;
    if (!rows.length) {
      if (!page) localStorage.setItem(marker, "done");
      return;
    }
    recordArchiveDiagnostic("request", action, "started", { data: { source } });
    let roomId = page?.items[0]?.roomId;
    let items;
    if (page) {
      items = page.items;
    } else {
      reason = "platform";
      const { createLiveControlApi } = await import("../liveControl/api");
      if (!current()) return;
      const api = createLiveControlApi(session);
      roomId = await api.getOwnRoomId();
      if (!current()) return;
      items = rows.some(row => row.roomId === roomId)
        ? await collectReplays(roomId, n => api.getReplays(n, true), current) : [];
    }
    if (!items || !current()) return;
    const { changes, ...counts } = matchReplays(rows.filter(row => row.roomId === roomId), items);
    reason = "write";
    const updated = await repository.correctReplayMetadata(changes);
    if (updated) notifyArchiveRevision();
    if (updated !== changes.length) reason = "concurrent-change";
    else if (!page && current()) localStorage.setItem(marker, "done");
    recordArchiveDiagnostic(updated === changes.length ? "success" : "skip", action,
      updated === changes.length ? "checked" : reason, { roomId, count: updated, data: { source, ...counts } });
  } catch {
    recordArchiveDiagnostic("failure", action, "failed", { data: { source, reason } });
  }
}
