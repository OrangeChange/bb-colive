import { uiText } from "../i18n/index.ts";
import type { ConnState } from "../protocol/types";
import { isDebugRoom } from "../debug/debugRoom.ts";

/** 同一房间重连时可暂时复用旧档位，切换主播时必须清空。 */
export function keepSameRoomGuardProfile(
  previous: Pick<ConnState, "roomId" | "roomGuardProfile">,
  nextRoomId: number | undefined,
): Pick<ConnState, "roomGuardProfile"> {
  if (nextRoomId != null && previous.roomId === nextRoomId && previous.roomGuardProfile) {
    return { roomGuardProfile: previous.roomGuardProfile };
  }
  return {};
}

/** 真实房间断开后保留主播上下文，调试房间退出后清除身份。 */
export function toClosedState(state: ConnState): ConnState {
  if (isDebugRoom(state.roomId)) return { status: "closed", message: uiText("connectionState.toClosedState.message") };
  return { ...state, status: "closed", message: uiText("connectionState.toClosedState.message") };
}
