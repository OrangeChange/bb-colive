import type {
  ConnectionCallbacks,
  ConnectParams,
  AnchorInfo,
} from "../protocol/connection.ts";
import type { RoomInitData } from "../protocol/api.ts";
import { DEBUG_ROOM_ID } from "./debugRoom.ts";
import { debugRuntime } from "./debugRuntime.ts";
import { uiText } from "../i18n/index.ts";
export class DebugConnection {
  private unsub?: () => void;
  private exitSub?: () => void;
  private updateSub?: () => void;
  private resourceSub?: () => void;
  readonly liveStatusRevision = 0;
  get anchor(): AnchorInfo {
    return {
      roomIdInput: "0000",
      realRoomId: DEBUG_ROOM_ID,
      uname: uiText("debug.title"),
      liveStatus: 1,
    };
  }
  get isConnected() {
    return debugRuntime.getSnapshot().connected;
  }
  constructor(private callbacks: ConnectionCallbacks) {}
  async connect(_params: ConnectParams) {
    if (!this.isConnected) throw new Error(uiText("debug.inactive"));
    let resourceRoomId = debugRuntime.getSnapshot().resourceRoomId;
    const loadResources = () => {
      if (typeof window === "undefined") return;
      void import("../protocol/giftEffects").then(m =>
        m.loadGiftEffectResources(DEBUG_ROOM_ID, _params.cookie, resourceRoomId ?? 0));
    };
    loadResources();
    this.resourceSub = debugRuntime.subscribe(() => {
      const next = debugRuntime.getSnapshot().resourceRoomId;
      if (next === resourceRoomId) return;
      resourceRoomId = next;
      loadResources();
    });
    this.unsub = debugRuntime.subscribeEvents(this.callbacks.onEvent);
    this.updateSub = debugRuntime.subscribeUpdates((update) => {
      if (update.kind === "room") this.callbacks.onState(update.state);
      else if (update.kind === "activity")
        this.callbacks.onActivityUpdate?.(update.fact);
      else if (update.kind === "rank")
        this.callbacks.onLaplaceStateUpdate?.(update.update);
    });
    let connected = true;
    this.exitSub = debugRuntime.subscribe(() => {
      const next = this.isConnected;
      if (next === connected) return;
      connected = next;
      this.callbacks.onState(
        next
          ? {
              status: "connected",
              roomId: DEBUG_ROOM_ID,
              anchorName: uiText("debug.title"),
              title: uiText("debug.title"),
              liveStatus: 1,
              liveStartedAt: Date.now(),
            }
          : { status: "closed", roomId: DEBUG_ROOM_ID, liveStatus: 0 },
      );
    });
    this.callbacks.onState({
      status: "connected",
      roomId: DEBUG_ROOM_ID,
      shortId: 0,
      anchorName: uiText("debug.title"),
      title: uiText("debug.title"),
      liveStatus: 1,
      liveStartedAt: Date.now(),
    });
  }
  disconnect() {
    this.unsub?.();
    this.exitSub?.();
    this.updateSub?.();
    this.resourceSub?.();
    this.resourceSub = undefined;
    this.unsub = undefined;
    this.exitSub = undefined;
  }
  reconcileLiveStatus(_room: RoomInitData, _revision: number) {
    return false;
  }
}
