import { emitTo, listen, type UnlistenFn } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { createAppWindow } from "../appData";
import { uiText, type UiMessageKey } from "../i18n";
import {
  DEBUG_CONTROL_TIMEOUT_MS,
  DEBUG_CONTROL_LABEL,
  DEBUG_CONTROL_COMMAND,
  DEBUG_CONTROL_REPLY,
  DEBUG_CONTROL_STATE,
  createDebugControlHandler,
  applyDebugControlState,
  type DebugControlCommand,
  type DebugControlRequest,
  type DebugControlReply,
  type DebugControlStateMessage,
} from "./debugControlProtocol";
import type { DebugRuntimeState } from "./debugModel";
let host: Promise<() => void> | undefined;
export function startDebugControlHost(): Promise<() => void> {
  return (host ??= (async () => {
    const { debugRuntime } = await import("./debugRuntime");
    const handle = createDebugControlHandler(debugRuntime);
    let timer: ReturnType<typeof setTimeout> | undefined,
      tail = Promise.resolve(),
      count = 0,
      firstId: string | undefined,
      disposed = false;
    const publish = (force = false) => {
      if (disposed) return;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      const snapshot = debugRuntime.getSnapshot(),
        reset =
          force ||
          snapshot.records.length < count ||
          snapshot.records[0]?.id !== firstId;
      const { records, ...state } = snapshot;
      const offset = reset ? 0 : Math.max(0, count - 1);
      const message: DebugControlStateMessage = {
        state,
        records: records.slice(offset),
        offset,
        reset,
      };
      count = records.length;
      firstId = records[0]?.id;
      tail = tail
        .then(() => emitTo(DEBUG_CONTROL_LABEL, DEBUG_CONTROL_STATE, message))
        .catch(() => {});
    };
    const changed = () => {
      if (disposed) return;
      if (!debugRuntime.getSnapshot().running) {
        publish();
        return;
      }
      if (timer === undefined) timer = setTimeout(() => publish(), 60);
    };
    const stop = debugRuntime.subscribe(changed);
    const unlisten = await listen<DebugControlRequest>(
      DEBUG_CONTROL_COMMAND,
      async (event) => {
        const { id, expiresAt } = event.payload;
        let { command } = event.payload;
        let issues: import("./debugModel").DebugIssue[] = [];
        if (
          (command.type === "start" || command.type === "send-one") &&
          debugRuntime.getSnapshot().connected
        ) {
          const before = debugRuntime.getSnapshot();
          const ids =
            command.type === "send-one"
              ? [command.eventId]
              : command.preset.steps.flatMap((s) =>
                  s.kind === "send" ? s.events.map((e) => e.eventId) : [],
                );
          const { prepareDebugGiftResources } =
            await import("./debugGiftPreparation");
          const { loadGiftCatalogConfig } = await import("../protocol/gifts");
          const { getOfficialBlindPool } =
            await import("../protocol/officialBlind");
          const prepared = await prepareDebugGiftResources(
            command.config,
            ids,
            {
              catalog: () => loadGiftCatalogConfig(before.resourceRoomId ?? 0),
              pool: getOfficialBlindPool,
            },
          );
          issues = prepared.issues;
          const { getRoomInfo, getGiftEffectConfig } =
            await import("../protocol/api");
          const { useSession } = await import("../stores/session");
          const session = useSession.getState().session;
          const { prepareDebugMediaResources } = await import("./debugMediaPreparation");
          const { prepareRoomEmoticons } = await import("../protocol/danmakuSending");
          const media = await prepareDebugMediaResources(prepared.config, ids, async () => {
            if (!before.resourceRoomId) throw new Error("room");
            return (await prepareRoomEmoticons(before.resourceRoomId, session?.cookie ?? "")).packages;
          });
          prepared.config = media.config;
          issues.push(...media.issues);
          const latestCount = [...before.records]
            .reverse()
            .flatMap((r) =>
              (r.updates ?? []).flatMap((u) =>
                u.kind === "room" &&
                u.state.roomGuardProfile?.guardCount !== undefined
                  ? [u.state.roomGuardProfile.guardCount]
                  : [],
              ),
            )[0];
          for (const event of prepared.config.events.filter(
            (e) => ids.includes(e.id) && ["guard", "honor"].includes(e.type),
          )) {
            const auto =
              event.type === "honor"
                ? event.data.honorLinked !== false
                : (event.data.guardEffectMode ??
                    (event.data.guardEffect ? "manual" : "auto")) === "auto";
            if (
              !auto &&
              (event.type !== "guard" ||
                event.data.guardEffectMode !== "manual")
            )
              continue;
            try {
              const room = before.resourceRoomId;
              if (!room) throw Error("guard-source");
              const count =
                latestCount ??
                (room
                  ? (await getRoomInfo(room, session?.cookie)).guard_info?.count
                  : undefined);
              if (count === undefined) throw Error("guard-source");
              event.data = {
                ...event.data,
                roomGuardCount: count,
                ...(event.type === "honor"
                  ? { honorLinked: true }
                  : {
                      ...(auto ? { guardEffect: undefined } : {}),
                      purchaseEffectIds: (
                        await import("../protocol/giftEffects")
                      )
                        .parseGuardEffectResources(
                          await getGiftEffectConfig(room!, session?.cookie),
                        )
                        .map((r) => r.id),
                    }),
              };
            } catch {
              issues.push({
                key: "debugPanel.guardSourceFailed",
                eventId: event.id,
              });
            }
          }
          command = { ...command, config: prepared.config };
          if (
            !debugRuntime.getSnapshot().connected ||
            debugRuntime.getSnapshot().resourceRoomId !== before.resourceRoomId
          )
            issues = [{ key: "debugPanel.issue.notConnected" }];
        }
        if (!issues.length) issues = handle(command, expiresAt);
        publish(command.type === "state");
        void emitTo(DEBUG_CONTROL_LABEL, DEBUG_CONTROL_REPLY, {
          id,
          issues,
          config: "config" in command ? command.config : undefined,
        } satisfies DebugControlReply);
      },
    );
    return () => {
      disposed = true;
      stop();
      unlisten();
      if (timer !== undefined) clearTimeout(timer);
      debugRuntime.exit();
      host = undefined;
    };
  })());
}
let opening: Promise<void> | undefined;
export function openDebugControlWindow(): Promise<void> {
  return (opening ??= (async () => {
    await startDebugControlHost();
    const { debugRuntime } = await import("./debugRuntime");
    if (!debugRuntime.getSnapshot().connected)
      throw new Error(uiText("debug.inactive"));
    const existing = await WebviewWindow.getByLabel(DEBUG_CONTROL_LABEL);
    if (existing) {
      await existing.unminimize();
      await existing.show();
      await existing.setFocus();
      return;
    }
    await createAppWindow(DEBUG_CONTROL_LABEL, {
      url: "?window=debug-control",
      title: uiText("debugPanel.title" as UiMessageKey),
      width: 1160,
      height: 820,
      minWidth: 800,
      minHeight: 560,
      resizable: true,
      decorations: false,
      transparent: false,
      visible: true,
    });
  })().finally(() => {
    opening = undefined;
  }));
}
export function sendDebugControlCommand(
  command: DebugControlCommand,
): Promise<DebugControlReply> {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const expiresAt = Date.now() + DEBUG_CONTROL_TIMEOUT_MS;
    let stop: UnlistenFn | undefined,
      finished = false;
    const finish = (error?: unknown, reply?: DebugControlReply) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      stop?.();
      error ? reject(error) : resolve(reply!);
    };
    const timer = setTimeout(
      () => finish(new Error(uiText("debug.commandTimeout"))),
      DEBUG_CONTROL_TIMEOUT_MS,
    );
    void listen<DebugControlReply>(DEBUG_CONTROL_REPLY, (event) => {
      if (event.payload.id !== id) return;
      const issues = event.payload.issues;
      if (issues.length) {
        const error = new Error(
          issues
            .map((issue) => uiText(issue.key as UiMessageKey, issue.params))
            .join(" "),
        );
        Object.assign(error, { issues, config: event.payload.config });
        finish(error);
      } else finish(undefined, event.payload);
    })
      .then((unlisten) => {
        if (finished) {
          unlisten();
          return;
        }
        stop = unlisten;
        return emitTo("main", DEBUG_CONTROL_COMMAND, {
          id,
          expiresAt,
          command,
        } satisfies DebugControlRequest);
      })
      .catch(finish);
  });
}
export async function subscribeDebugControlState(
  update: (state: DebugRuntimeState) => void,
): Promise<() => void> {
  let previous: DebugRuntimeState | undefined;
  const stop = await listen<DebugControlStateMessage>(
    DEBUG_CONTROL_STATE,
    (event) => {
      const message = event.payload;
      previous = applyDebugControlState(previous, message);
      update(previous);
    },
  );
  try {
    await sendDebugControlCommand({ type: "state" });
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}
