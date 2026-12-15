import { patchGuardAvatar } from '../protocol/guardAvatar.ts';
import {isDebugRoom,debugRoomInput,DEBUG_ROOM_ID} from "../debug/debugRoom";
import { recordOperation } from '../diagnostics/operationDiagnostics';
import {debugRuntime} from "../debug/debugRuntime";
import { useTranslation } from "../translation/store.ts";
import { translationSnapshot, acceptTranslationEvent, observeTranslationRemoval } from "../translation/runtime.ts";
import { getUiLanguage, subscribeUiLanguage, uiText, UiMessageError } from "../i18n/index.ts";
import { resolveOutputScheme } from "./obsConfigurationIdentity.ts";
import { getEventEffect } from "../protocol/giftEffects.ts";
import { createNativeEventVisibilityPredicate } from '../events/outputEventPolicy.ts';
import { compatibleEventDecisionOf } from '../compat/CompatibleEventRenderer.tsx';
import { blivechatExternalHtmlUrlOf } from "../compat/blivechat/externalHtmlBridge";
import { resolveObsRenders } from './obsRenders.ts';
function outputThemePolicy(snapshot: ObsThemeSnapshot, arrangement?: Output["arrangement"]) {
  const renders = resolveObsRenders(snapshot);
  const nativeAllows = createNativeEventVisibilityPredicate('eventVisibility' in snapshot ? snapshot.eventVisibility : undefined);
  return {
    nativeMain: !renders.main,
    arrangement,
    allowsMain: (event: import('../protocol/types.ts').DanmakuEvent) => renders.main ? compatibleEventDecisionOf(renders.main, event) !== 'omit' : nativeAllows(event),
    allowsSticky: (event: import('../protocol/types.ts').DanmakuEvent) => renders.sticky ? compatibleEventDecisionOf(renders.sticky, event) !== 'omit' : nativeAllows(event),
  };
}
import {createPreviewResourceSender} from "../preview/stylePreviewResources.ts";
import { getPreview,subscribePreview } from "../preview/stylePreviewSession.ts";
import { previewMessage } from "../preview/stylePreviewProtocol.ts";
import type { StylePreviewSnapshot } from "../preview/stylePreviewState.ts";
import { obsSamplePreferences } from "./obsBrowserState.ts";
import { useVoiceSettings } from "../voice/voiceSettings.ts";
import { applyRoomGuardProfileToEvents } from "../protocol/roomGuardProfile.ts";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { nativeObsConfigurationStore } from "./nativeObsConfigurations.ts";
import {
  loadObsThemeSnapshot,
  type ObsThemeSnapshot,
} from "./nativeObsTheme.ts";
import { roomSessions } from "./sharedRoomConnection.ts";
import { createObsOutputState } from "./obsOutputState.ts";
import { useSession } from "../stores/session.ts";
import { diffObsState } from "./obsProtocol.ts";
import { MsgType } from "../protocol/types.ts";
import { useGeneralSettings } from "../generalSettings.ts";
import { useTheme } from "../theme.ts";
import { createEventWindowPreferences } from "../windows/eventWindowPreferences.ts";
import { DEFAULT_DISPLAY_WINDOW_FILTERS } from '../eventFilterSettings.ts';
import { loadSceneSettings, SCENE_SETTINGS_KEY } from "../components/sceneSettings.ts";
import { compatibleRandomSamples } from "../preview/compatibleRandomSamples.ts";
import { DEFAULT_STYLE_PREVIEW_POLICY } from "../preview/stylePreviewPolicy.ts";
import { obsSampleEvents } from "./obsSamples.ts";
import type { ConnState } from "../protocol/types.ts";
import type { LaplaceStateUpdate } from "../protocol/laplaceCompatibility.ts";
import type { ObsQuery, ObsWireState } from "./obsProtocol.ts";

type Lease = Awaited<ReturnType<typeof roomSessions.acquire>>;
type Output = {
  identity: string;
  arrangement?: import("../events/eventArrangement.ts").EventArrangement;
  configurationScheme?: "follow" | "light" | "dark";
  query: ObsQuery;
  clients: Set<string>;
  model: ReturnType<typeof createObsOutputState>;
  snapshot: ObsThemeSnapshot;
  connection: ConnState;
  updates: Map<string, LaplaceStateUpdate>;
  lease?: Lease;
  releaseAt?: number;
  last?: ObsWireState;
  sequence: number;
  giftEffectSession: string;
  giftEffectSequence: number;
  sampleAt?: number;
  sample: boolean;
  batchTimer?: ReturnType<typeof setTimeout>;
  nextBatchAt?: number;
  nextExpiry: number;
};
const outputs = new Map<string, Output>();
const renderFailures = new Map<
  string,
  { clientId: string; configurationId?: string; message: string; localizedError?: UiMessageError }
>();
const publishRenderFailures = () =>
  emit("obs:render-failures", [...renderFailures.values()].map(({ localizedError, ...failure }) => ({
    ...failure, message: localizedError ? uiText(localizedError.messageKey, localizedError.parameters) : failure.message,
  })));
const previewClients = new Map<string,{last:StylePreviewSnapshot|null;tail:Promise<void>;encode:ReturnType<typeof createPreviewResourceSender>}>();
function sendCurrentPreview(id:string,initial=false){const client=previewClients.get(id);if(!client)return;const state=getPreview(),message=previewMessage(initial?null:client.last,state);client.tail=client.tail.then(()=>send(id,client.encode(message,initial))).catch(()=>{});client.last=state;}
const clients = new Map<string, { query: ObsQuery; output?: Output; delta?: boolean }>();
function preferences(sample: boolean, arrangement?: Output["arrangement"]) {
  const settings = useGeneralSettings.getState();
  const effects = arrangement?.mode !== "random";
  const prefs = {
    ...createEventWindowPreferences(settings, loadSceneSettings()),
    sceneFilters: undefined,
    displayFilters: DEFAULT_DISPLAY_WINDOW_FILTERS,
    showGiftEffect: effects && settings.showObsGiftEffect,
    showGuardEffect: effects && settings.showObsGuardEffect,
  };
  const result = sample ? obsSamplePreferences(prefs) : prefs;
  return effects ? result : { ...result, stickyEvents: { ...result.stickyEvents, obsEnabled: false } };
}
const scheme = () => {
  const mode = useTheme.getState().mode;
  return mode === "system"
    ? matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light"
    : mode;
};
const send = async (clientId: string, message: unknown) => {
  message = { ...(message as object), uiLanguage: getUiLanguage() };
    const type = (message as {type?:string}).type;
    try {
  if (clientId.startsWith("preview:"))
    await emit("obs:state", { clientId, message });
  else
    await invoke("obs_send", { clientId, payload: message });
    recordOperation('browser-output', 'send', 'sent', { requestId: clientId, type });
    } catch {
      recordOperation('browser-output', 'send', 'failure', { requestId: clientId, type, errorClass: 'transport' });
    }
};
function schedulePublish(output: Output) {
  output.batchTimer ??= setTimeout(() => publish(output), Math.max(0, (output.nextBatchAt ?? 0) - performance.now()));
}
function publish(output: Output, force = false) {
  output.nextBatchAt = performance.now() + 50;
  const state = output.model.snapshot(output.sampleAt ?? Date.now());
  if (!output.sample && isDebugRoom(output.connection.roomId) && !debugRuntime.getSnapshot().connected) {
    state.events = [];
    state.sticky = [];
  }
  if (output.connection.roomGuardProfile && output.snapshot.roomId != null) {
    state.events = applyRoomGuardProfileToEvents(
      state.events,
      output.snapshot.roomId,
      output.connection.roomGuardProfile,
    ).map((event, index) => ({
      ...event,
      receivedAt: state.events[index].receivedAt,
    }));
    state.sticky = state.sticky.map((card) => ({
      ...card,
      event: applyRoomGuardProfileToEvents(
        [card.event],
        output.snapshot.roomId!,
        output.connection.roomGuardProfile!,
      )[0],
    }));
  }
  const clean = <T extends (typeof state.sticky)[number]["event"]>(
    event: T,
  ) => {
    const { raw: _raw, ...value } = event;
    return value;
  };
  state.events = state.events.map(clean);
  state.sticky = state.sticky.map((card) => ({
    ...card,
    event: clean(card.event),
  }));
  const visibleUsers = new Set(
    [...state.events, ...state.sticky.map((card) => card.event)].map((event) =>
      String(event.user?.uid),
    ),
  );
  const userNicknames = Object.fromEntries(
    Object.entries(useVoiceSettings.getState().userNicknames).filter(([uid]) =>
      visibleUsers.has(uid),
    ),
  );
  const value = {
    giftEffectSession: output.giftEffectSession,
    giftEffectSequence: output.giftEffectSequence,
    snapshot: output.snapshot,
    ...state,
    userNicknames,
    translation: translationSnapshot([...state.events, ...state.sticky.map(card => card.event)]),
    sampleAt: output.sampleAt,
    arrangement: output.arrangement,
    preferences: preferences(output.sample, output.arrangement),
    scheme: resolveOutputScheme(scheme(), output.configurationScheme, output.query.mode),
    outputScheme: output.query.mode === "light" || output.query.mode === "dark" ? output.query.mode : output.configurationScheme,
    palette: useTheme.getState().palette,
    customColor: useTheme.getState().customColor,
    connection: output.connection,
    roomUpdates: [...output.updates.values()],
  };
  const now = output.sampleAt ?? Date.now();
  const expiryTimes = [
    ...state.sticky.map(card => card.expiresAt),
    ...(value.preferences.eventExpiry.enabled ? state.events.map(event => event.receivedAt + value.preferences.eventExpiry.seconds * 1000) : []),
  ].filter(time => time > now);
  output.nextExpiry = expiryTimes.length ? Math.min(...expiryTimes) : Infinity;
  if (output.batchTimer) clearTimeout(output.batchTimer);
  output.batchTimer = undefined;
  const message: ObsWireState = {
    type: "state", identity: output.identity, sequence: output.sequence + 1, ...value,
  };
  const previous = output.last;
  const full = force || !previous || previous.snapshot !== message.snapshot ||
    (previous.customColor !== undefined && message.customColor === undefined);
  const delta = full ? null : diffObsState(previous, message);
  if (!full && !delta) return;
  output.sequence = message.sequence;
  output.last = message;
  output.clients.forEach(id => {
    void send(id, delta && clients.get(id)?.delta ? delta : message);
  });
}
function detach(clientId: string, clearFailure = true) {
    recordOperation('browser-output', 'client', 'disconnected', { requestId: clientId });
  previewClients.delete(clientId);
  if (clearFailure && renderFailures.delete(clientId)) void publishRenderFailures();
  const current = clients.get(clientId);
  clients.delete(clientId);
  const output = current?.output;
  if (!output) return;
  output.clients.delete(clientId);
  if (!output.clients.size) output.releaseAt = Date.now() + 30_000;
}
async function attach(clientId: string, query: ObsQuery) {
  if(query.preview==="current"){detach(clientId);previewClients.set(clientId,{last:null,tail:Promise.resolve(),encode:createPreviewResourceSender()});sendCurrentPreview(clientId,true);return;}
  const previous = clients.get(clientId);
  detach(clientId, previous?.query.config !== query.config || previous?.query.theme !== query.theme);
  const current = {
    query,

    output: undefined as Output | undefined,
  };
  clients.set(clientId, current);
  try {
    const configuration = (await nativeObsConfigurationStore.load()).find(
      (c) => c.id === query.config,
    );
    if (!configuration)
      throw new UiMessageError("obsHost.attach");
    if (query.mode && query.mode !== "light" && query.mode !== "dark") throw new UiMessageError("obsHost.attach2");
    const room = query.room || configuration.roomId;
    if (!room || !/^\d+$/.test(room) || (Number(room) <= 0 && !debugRoomInput(room)))
      throw new UiMessageError("obsHost.attach3");
    let snapshot = await loadObsThemeSnapshot(configuration.id);
    if (!snapshot) throw new UiMessageError("obsHost.attach4");
    if(debugRoomInput(room))snapshot={...snapshot,roomId:DEBUG_ROOM_ID};
    const sample = query.preview === "sample";
    const arrangement = snapshot.mode === "blivechat" && blivechatExternalHtmlUrlOf(snapshot.document) ? undefined : configuration.arrangement;
    const session = useSession.getState();
    if (!sample && !debugRoomInput(room) && (!session.session || session.phase !== "loggedIn"))
      throw new UiMessageError("obsHost.attach5");
    let pendingEvents: Parameters<
      ReturnType<typeof createObsOutputState>["accept"]
    >[0][] = [];
    let output: Output | undefined;
    let pendingState: ConnState | undefined;
    const pendingUpdates = new Map<string, LaplaceStateUpdate>();
    const pendingActivities: import('../events/activityLifecycle').ActivityFacts[] = [];
    const lease = sample
      ? undefined
      : await roomSessions.acquire(
          {
            roomIdInput: room,
            cookie: session.session?.cookie ?? "",
            uid: Number(session.session?.mid ?? 0),
          },
          {
            onActivityUpdate: fact => {
              if (output) { output.model.acceptActivity(fact); schedulePublish(output); }
              else pendingActivities.push(fact);
            },
            onEvent: (event) => {
              observeTranslationRemoval(event);
              if (output) {
                if (output.model.accept(event, Date.now()) === false) return;
                acceptTranslationEvent(event, "obs");
                if (event.msgType === MsgType.Recall || event.msgType === MsgType.ScDeleted) publish(output);
                else schedulePublish(output);
              } else pendingEvents.push(event);
            },
            onEventUpdate: event => {
              if (output) {
                output.model.updateAvatar(event);
                schedulePublish(output);
              } else {
                for (let i = 0; i < pendingEvents.length; i++) pendingEvents[i] = patchGuardAvatar(pendingEvents[i], event);
              }
            },
            onState: (state) => {
              if (output) {
                if (isDebugRoom(output.snapshot.roomId) && state.status === "closed") {
                  output.model.clear();
                  output.updates.clear();
                  output.giftEffectSession = crypto.randomUUID();
                  output.giftEffectSequence = 0;
                }
                output.connection = state;
                publish(output);
              } else pendingState = state;
            },
            onLaplaceStateUpdate: (update) => {
              if (output) {
                output.updates.set(update.type, update);
                publish(output);
              } else pendingUpdates.set(update.type, update);
            },
          },
        );
    if (clients.get(clientId) !== current) {
      lease?.release();
      return;
    }
    const roomId = lease?.roomId ?? Number(room);
    snapshot = { ...snapshot, roomId };
    const identity = `${configuration.id}:${roomId}:${configuration.themeId}:${sample ? `sample:${query.kind ?? uiText("obsHost.attach.identity")}` : "live"}:${query.mode ?? configuration.scheme ?? "follow"}`;
    output = outputs.get(identity);
    if (output) {
      if (output.arrangement?.mode !== arrangement?.mode || output.arrangement?.limit !== arrangement?.limit || output.arrangement?.seconds !== arrangement?.seconds) {
        output.model.configure(preferences(sample, arrangement), output.sampleAt ?? Date.now(), outputThemePolicy(snapshot, arrangement));
      }
      if (output.lease) lease?.release();
      else if (lease) {
        output.lease = lease;
        if (pendingState) output.connection = pendingState;
      }
    } else {
      output = {
        identity,
        configurationScheme: configuration.scheme ?? "follow",
        query,
        clients: new Set(),
        model: createObsOutputState(
          roomId,
          preferences(sample, arrangement),
          outputThemePolicy({ ...snapshot, roomId }, arrangement),
          (event) => {
            if (!output) return;
            const resource = getEventEffect(event);
            if (!resource) return;
            const { raw: _raw, ...cleanEvent } = event;
            const message = {
              type: "gift-effect",
              session: output.giftEffectSession,
              sequence: ++output.giftEffectSequence,
              notice: { event: cleanEvent, resource },
            };
            output.clients.forEach((id) => {
              void send(id, message);
            });
          },
        ),
        snapshot: { ...snapshot, roomId },
        connection: pendingState ?? {
          status: sample ? "connected" : "connecting",
          roomId,
        },
        updates: pendingUpdates,
        lease,
        sequence: 0,
        giftEffectSession: crypto.randomUUID(),
        giftEffectSequence: 0,
        sampleAt: sample ? Date.now() : undefined,
        sample,
        nextExpiry: Infinity,
      };
      outputs.set(identity, output);
      if (sample) {
        const events = arrangement?.mode === "random" && snapshot.mode && snapshot.mode !== "native"
          ? compatibleRandomSamples(snapshot.mode, "static", { ...DEFAULT_STYLE_PREVIEW_POLICY, giftThreshold: 0,
              previewEventKinds: query.kind && query.kind !== "混合流" ? [query.kind] : [] }, true).events
          : obsSampleEvents(query.kind);
        events.forEach((event, index) =>
          output!.model.accept(
            { ...event, roomId, ts: Date.now() + index },
            Date.now(),
          ),
        );
      }
      pendingActivities.forEach(fact => output!.model.acceptActivity(fact));
      pendingEvents.forEach((event) => { output!.model.accept(event, Date.now()); acceptTranslationEvent(event, "obs"); });
      pendingEvents = [];
    }
    output.arrangement = arrangement;
    current.output = output;
    output.lease?.replay();
    output.clients.add(clientId);
    recordOperation('browser-output', 'client', 'connected', { requestId: clientId, count: output.clients.size });
    output.releaseAt = undefined;
    publish(output, true);
  } catch (error) {
    if (clients.get(clientId) === current) {
      const message = error instanceof Error ? error.message : uiText("obsHost.attach.message");
      renderFailures.set(clientId, { clientId, configurationId: query.config, message,
        localizedError: error instanceof UiMessageError ? error : error instanceof Error ? undefined : new UiMessageError("obsHost.attach.message"),
      });
      void publishRenderFailures();
      await send(clientId, { type: "status", message });
    }
  }
}
export async function startObsHost() {
  const stopPreview=subscribePreview(()=>{for(const id of previewClients.keys())sendCurrentPreview(id);});
  const stops = await Promise.all([
    listen<{ clientId: string; query: ObsQuery }>("obs:subscribe", (event) => {
      void attach(event.payload.clientId, event.payload.query);
    }),
    listen<string>("obs:unsubscribe", (event) => detach(event.payload)),
    listen<{ clientId: string; message: { type?: string; message?: string } }>(
      "obs:client-message",
      (event) => {
        const { clientId, message } = event.payload;
        const current = clients.get(clientId);
        if (message.type === "delta" && current) current.delta = true;
        else if (message.type === "failure") {
            recordOperation('browser-output', 'render', 'failure', { requestId: clientId, errorClass: 'client-render' });
          renderFailures.set(clientId, {
            clientId,
            configurationId: current?.query.config,
            message:
              message.message ||
              uiText("obsHost.startObsHost.stops.message"),
            localizedError: message.message ? undefined : new UiMessageError("obsHost.startObsHost.stops.message"),
          });
          void publishRenderFailures();
        } else if (message.type === "ready" && renderFailures.delete(clientId))
          void publishRenderFailures();
      },
    ),
    listen("obs:render-failures-request", () => {
      void publishRenderFailures();
    }),
    listen("obs:configurations-changed", async () => {
      const configurations = await nativeObsConfigurationStore.load();
      for (const [key, output] of outputs) {
        if (!output.query.config) continue;
        const configuration = configurations.find(item => item.id === output.query.config);
        if (!configuration) {
          if (output.batchTimer) clearTimeout(output.batchTimer);
          output.lease?.release();
          outputs.delete(key);
        }
      }
      for (const [id, current] of [...clients]) void attach(id, current.query);
    }),
    listen<ObsThemeSnapshot>("native-obs-theme-snapshot", (event) => {
      for (const output of outputs.values())
        if (output.query.config === event.payload.targetId) {
          output.snapshot = {
            ...event.payload,
            roomId: output.snapshot.roomId,
          };
          output.model.configure(preferences(output.sample, output.arrangement), Date.now(), outputThemePolicy(output.snapshot, output.arrangement));
          publish(output, true);
        }
    }),
  ]);
  const refreshSettings = () => {
    const now = Date.now();
    for (const output of outputs.values()) {
      output.model.configure(preferences(output.sample, output.arrangement), output.sampleAt ?? now);
      publish(output);
    }
  };
  const stopTranslation = useTranslation.subscribe((state, previous) => {
    if (state.settings === previous.settings && state.results === previous.results) return;
    for (const output of outputs.values()) {
      if (output.clients.size) schedulePublish(output);
    }
  });
  const stopGeneral = useGeneralSettings.subscribe(refreshSettings);
  const stopTheme = useTheme.subscribe(refreshSettings);
  const stopLanguage = subscribeUiLanguage(() => {
    void publishRenderFailures();
    for (const id of [...clients.keys(), ...previewClients.keys()]) void send(id, { type: "ui-language" });
  });
  const stopVoice = useVoiceSettings.subscribe((state, previous) => {
    if (state.userNicknames !== previous.userNicknames) refreshSettings();
  });
  const media = matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", refreshSettings);
  const sceneValue = () => {
    try { return localStorage.getItem(SCENE_SETTINGS_KEY); } catch { return null; }
  };
  let lastScene = sceneValue();
  const timer = setInterval(() => {
    const now = Date.now();
    const scene = sceneValue();
    if (scene !== lastScene) {
      lastScene = scene;
      refreshSettings();
    }
    for (const [key, output] of outputs) {
      if (output.releaseAt && output.releaseAt <= now) {
        if (output.batchTimer) clearTimeout(output.batchTimer);
        output.lease?.release();
        outputs.delete(key);
        continue;
      }
      if (!output.sample && now >= output.nextExpiry) publish(output);
    }
  }, 200);
  const stopSession = useSession.subscribe((state) => {
    if (state.phase === "loggedIn")
      for (const [id, current] of [...clients])
        if (
          !current.output ||
          (!current.output.sample && !current.output.lease)
        )
          void attach(id, current.query);
    if (state.phase === "loggedOut")
      for (const output of outputs.values())
        if (!output.sample) {
          output.lease?.release();
          output.lease = undefined;
          output.connection = {
            status: "error",
            message: uiText("obsHost.startObsHost.stopSession.message"),
          };
          publish(output);
        }
  });
  await invoke("obs_start_service").catch(() => undefined);
  return () => {
    clearInterval(timer);
    stopTranslation();
    stopGeneral();
    stopTheme();
    stopLanguage();
    stopVoice();
    media.removeEventListener("change", refreshSettings);
    stopPreview();previewClients.clear();
    stopSession();
    stops.forEach((stop) => stop());
    outputs.forEach((output) => {
      if (output.batchTimer) clearTimeout(output.batchTimer);
      output.lease?.release();
    });
    outputs.clear();
    clients.clear();
  };
}
