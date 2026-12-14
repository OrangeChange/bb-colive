import { uiText } from "../i18n/index.ts";
import { isDebugRoom } from "../debug/debugRoom.ts";
import type {
  ConnectParams,
  ConnectionCallbacks,
  AnchorInfo,
} from "../protocol/connection.ts";
import { MsgType, type ConnState } from "../protocol/types.ts";
import type { RoomInitData } from "../protocol/api.ts";
import type { LaplaceStateUpdate } from "../protocol/laplaceCompatibility.ts";
import {
  activityEventKey,
  createActivityLifecycle,
} from "../events/activityLifecycle.ts";
export interface RoomConnection {
  connect(params: ConnectParams): Promise<void>;
  disconnect(): void;
  readonly anchor: AnchorInfo | null;
  readonly isConnected: boolean;
  readonly diagnosticConnectionId?: string;
  readonly liveStatusRevision: number;
  reconcileLiveStatus(room: RoomInitData, revision: number): boolean;
}
export function createRoomSessions(ports: {
  loadInfo?: (roomId: number, cookie: string) => Promise<{
    title: string; coverUrl?: string; liveStartTime?: number; room_info?: { room_id?: number };
  }>;
  report?: (outcome: string, data: Record<string, unknown>) => void;
  resolveRoom(input: string, cookie: string): Promise<number>;
  create(callbacks: ConnectionCallbacks, roomId: number): RoomConnection;
}) {
  type Entry = {
    connection: RoomConnection;
    callbacks: Set<ConnectionCallbacks>;
    state?: ConnState;
    updates: Map<string, LaplaceStateUpdate>;
    activities: ReturnType<typeof createActivityLifecycle>;
    ready: Promise<void>;
    failed: boolean;
    refresh: (source: "saved" | "room-change" | "live-start" | "reconnected") => void;
    invalidate: () => void;
  };
  const rooms = new Map<number, Entry>();
  const connect = (entry: Entry, params: ConnectParams, roomId: number) => {
    entry.invalidate?.();
    if (entry.failed) entry.state = undefined;
    entry.failed = false;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pendingStart: number | undefined;
    entry.invalidate = () => { revision++; clearTimeout(timer); pendingStart = undefined; };
    entry.refresh = (source) => {
      const load = ports.loadInfo;
      if (!load || isDebugRoom(roomId) || !entry.state) return;
      const start = source === "live-start" ? entry.state.liveStartedAt : pendingStart;
      entry.invalidate();
      pendingStart = start;
      const id = revision;
      const requestId = crypto.randomUUID();
      const run = async (attempt: number) => {
        const data = { roomId, source, attempt, requestId };
        ports.report?.("started", data);
        const info = await load(roomId, params.cookie).catch(() => undefined);
        const state = entry.state;
        if (id !== revision || !state || rooms.get(roomId) !== entry) {
          ports.report?.("ignored", { ...data, reason: "superseded" });
          return;
        }
        const mismatch = (info?.room_info?.room_id && info.room_info.room_id !== roomId)
          || (start && (state.liveStatus !== 1 || state.liveStartedAt !== start || info?.liveStartTime !== start));
        const incomplete = info && (!info.title.trim() || (!info.coverUrl && state.coverUrl));
        const lagging = info && source === "room-change" && state.title && info.title !== state.title;
        if (!info || mismatch || !info.title.trim() || (attempt === 1 && (lagging || incomplete))) {
          ports.report?.(attempt === 1 ? "partial" : "failure", {
            ...data, reason: !info ? "request" : mismatch ? "identity-mismatch" : lagging ? "not-synced" : "incomplete",
          });
          if (attempt === 1) timer = setTimeout(() => void run(2), 1500);
          else pendingStart = undefined;
          return;
        }
        pendingStart = undefined;
        const title = info.title.trim();
        const coverUrl = info.coverUrl?.trim() || state.coverUrl;
        const changedKeys = [title !== state.title && "title", coverUrl !== state.coverUrl && "cover"].filter(Boolean).join(",");
        entry.state = { ...state, title, coverUrl };
        ports.report?.(incomplete ? "partial" : "success", { ...data, changedKeys, ...(incomplete ? { reason: "missing-cover" } : {}) });
        entry.callbacks.forEach(cb => cb.onState(entry.state!, start));
      };
      timer = setTimeout(() => void run(1), 200);
    };
    entry.ready = entry.connection
      .connect({ ...params, roomIdInput: String(roomId) })
      .catch((error) => {
        entry.failed = true;
        entry.state = {
          status: "error",
          roomId,
          message:
            error instanceof Error
              ? ((error as Error & { friendly?: string }).friendly ??
                error.message)
              : uiText("obsRoomSessions.createRoomSessions.connect.message"),
        };
        entry.callbacks.forEach((cb) => cb.onState(entry.state!));
      });
  };
  return {
    refreshRoom(roomId: number) {
      rooms.get(roomId)?.refresh("saved");
    },
    async acquire(
      params: ConnectParams,
      callbacks: ConnectionCallbacks,
      onConnection?: (connection: RoomConnection) => void,
    ) {
      const roomId = await ports.resolveRoom(params.roomIdInput, params.cookie);
      let entry = rooms.get(roomId);
      if (!entry) {
        const subscribers = new Set([callbacks]);
        const current = {} as Entry;
        const activities = createActivityLifecycle();
        let reconnecting = false;
        const connection = ports.create({
          onEvent: (event) => {
            if (current.state && event.msgType === MsgType.RoomChange) {
              const title = event.stats?.roomTitle?.trim();
              if (title) current.state = { ...current.state, title };
              current.refresh("room-change");
            }
            if (
              current.state &&
              (event.msgType === MsgType.LiveStart ||
                event.msgType === MsgType.LiveEnd)
            ) {
              const previous = current.state;
              current.state = {
                ...current.state,
                liveStatus: event.msgType === MsgType.LiveStart ? 1 : 0,
                ...(event.msgType === MsgType.LiveStart
                  ? { liveStartedAt: event.liveIdentity?.sourceLiveStartedAt }
                  : {}),
              };
              if (event.msgType === MsgType.LiveEnd) current.invalidate();
              else if (previous.liveStatus !== 1 || previous.liveStartedAt !== current.state.liveStartedAt)
                current.refresh("live-start");
            }
            const key = activityEventKey(event);
            const before = key ? activities.get(key) : undefined;
            const fact = activities.accept(event);
            if (fact && before !== fact)
              subscribers.forEach((cb) => cb.onActivityUpdate?.(fact));
            const projected = activities.project(event);
            subscribers.forEach((cb) => cb.onEvent(projected));
          },
          onEventUpdate: event => subscribers.forEach(cb => cb.onEventUpdate?.(event)),
          onActivityUpdate: (fact) => {
            const previous = activities.get(
              `${fact.roomId}:${fact.kind}:${fact.activityId}`,
            );
            const next = activities.acceptFact(fact);
            if (next !== previous)
              subscribers.forEach((cb) => cb.onActivityUpdate?.(next));
          },
          onState: (state) => {
            const previous = current.state;
            if (isDebugRoom(roomId) && state.status === "closed") {
              activities.clear();
              current.updates.clear();
              current.state = state;
            } else {
              // 状态心跳和重连可能携带连接初期的旧资料。
              current.state = { ...previous, ...state,
                title: previous?.title ?? state.title,
                coverUrl: previous?.coverUrl ?? state.coverUrl };
              if (state.status === "closed" || state.status === "error" ||
                (previous?.liveStatus === 1 && current.state.liveStatus !== 1)) current.invalidate();
              if (previous && current.state.liveStatus === 1 && state.status === "connected"
                && (previous.liveStatus !== 1 || previous.liveStartedAt !== current.state.liveStartedAt))
                current.refresh("live-start");
              else if (reconnecting && state.status === "connected")
                current.refresh("reconnected");
              if (state.status !== "connecting") reconnecting = state.status === "reconnecting";
            }
            subscribers.forEach((cb) => cb.onState(current.state!));
          },
          onLaplaceStateUpdate: (update) => {
            current.updates.set(update.type, update);
            subscribers.forEach((cb) => cb.onLaplaceStateUpdate?.(update));
          },
        }, roomId);
        Object.assign(current, {
          connection,
          callbacks: subscribers,
          updates: new Map(),
          activities,
          ready: Promise.resolve(),
          failed: false,
        });
        entry = current;
        rooms.set(roomId, current);
        onConnection?.(connection);
        connect(current, params, roomId);
      } else {
        entry.callbacks.add(callbacks);
        onConnection?.(entry.connection);
        if (entry.failed) {
          entry.connection.disconnect();
          connect(entry, params, roomId);
        }
      }
      let released = false;
      const owned = entry;
      return {
        roomId,
        connection: entry.connection,
        ready: entry.ready,
        replay() {
          owned.activities
            .snapshot()
            .forEach((fact) => callbacks.onActivityUpdate?.(fact));
          if (owned.state) callbacks.onState(owned.state);
          owned.updates.forEach((update) =>
            callbacks.onLaplaceStateUpdate?.(update),
          );
        },
        release() {
          if (released) return;
          released = true;
          owned.callbacks.delete(callbacks);
          if (!owned.callbacks.size) {
            owned.invalidate();
            owned.connection.disconnect();
            if (rooms.get(roomId) === owned) rooms.delete(roomId);
          }
        },
      };
    },
    inspect() {
      return [...rooms].map(([roomId, entry]) => ({
        roomId,
        subscribers: entry.callbacks.size,
        status: entry.state?.status,
      }));
    },
  };
}
