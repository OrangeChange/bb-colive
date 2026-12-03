import type { DebugRuntimeState } from "./debugModel.ts";
import type { StatsInfo } from "../protocol/types.ts";
import { MsgType } from "../protocol/eventTypeCodes.ts";
import type {
  RoomOverview,
  ContributionRank,
  GuardPage,
} from "../protocol/roomInsights.ts";
import { DEBUG_ROOM_ID } from "./debugRoom.ts";

export function debugInsights(state: DebugRuntimeState) {
  let contribution: ContributionRank = { users: [], total: 0 },
    guard: GuardPage = { top3: [], users: [], total: 0, page: 1 };
  let guards: number | undefined, liveStatus: number | undefined;
  let stats: StatsInfo = {};
  for (const record of state.records) {
    for (const event of record.events) {
      stats = { ...stats, ...event.stats };
      if (event.msgType === MsgType.LiveStart) liveStatus = 1;
      if (event.msgType === MsgType.LiveEnd) liveStatus = 0;
      if (event.guard?.roomGuardCount !== undefined)
        guards = event.guard.roomGuardCount;
    }
    for (const update of record.updates ?? []) {
      if (update.kind === "insights") {
        contribution = update.contribution ?? contribution;
        guard = update.guard ?? guard;
      }
      if (update.kind === "room" && update.state.roomGuardProfile)
        guards = update.state.roomGuardProfile.guardCount;
    }
  }
  const overview: RoomOverview = {
    roomId: DEBUG_ROOM_ID,
    anchorUid: 0,
    newRank: true,
    topContributors: contribution.users.slice(0, 3),
    guards: guards ?? guard.total,
    title: stats.roomTitle,
    area: stats.roomArea,
    viewers: stats.online ?? stats.rankCount ?? contribution.total,
    viewerText: stats.onlineText ?? stats.rankCountText,
    startedAt: stats.liveStartedAt,
    liveStatus,
    watched: stats.watched,
    likes: stats.likes,
    fansClub: stats.fansClub,
  };
  return { overview, contribution, guard };
}
