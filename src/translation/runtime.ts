import { createRecentConversation } from "./conversation.ts";
import { recordOperation } from '../diagnostics/operationDiagnostics.ts';
import { isLlm } from "./llmModels.ts";
import { validTranslationResult, isTranslationResultError } from "./resultValidation.ts";
import { resolveTemplate, templateKeyForEvent } from "../voice/localizedTemplates.ts";
import { useVoiceSettings } from "../voice/voiceSettings.ts";
import { VOICE_LANGUAGES, type VoiceLanguage, type VoiceEvent } from "../voice/voiceTypes.ts";
import { projectEventFields } from "./eventFields.ts";
import { eventSpeech } from "./eventSpeech.ts";
import { isTranslationLanguageError } from "./languageSupport.ts";
import {
  eventTranslationMarkerKey,
  eventTranslationFields,
  fieldEvent,
  fieldTranslation,
} from "./eventFields.ts";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { emit, emitTo, listen } from "@tauri-apps/api/event";
import { MsgType, type DanmakuEvent } from "../protocol/types.ts";
import { createTranslationQueue } from "./queue.ts";
import { translateText, type TranslationHttpRequest } from "./providers.ts";
import {
  retainTranslationResults,
  automaticTranslationEnabled,
  translationDisplay,
  translationConfigKey,
  translationEventKey,
  translationKey,
  translationText,
  type TranslationOutput,
  type TranslationSettings,
} from "./model.ts";
import {
  currentTranslationOutput,
  useTranslation,
  type TranslationState,
} from "./store.ts";

let host = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let storage:
  Awaited<ReturnType<typeof import("../appData.ts").load>> | undefined;
const stops: (() => void)[] = [];
type TranslationUpdate = Omit<TranslationState, "results"> & {
  results: TranslationState["results"];
  removed: string[];
};
export async function translationTransport(
  request: TranslationHttpRequest,
): Promise<unknown> {
  if (isTauri()) {
    try {
      return await invoke("translation_request", { request });
    } catch (error) {
      throw new Error(String(error));
    }
  }
  if (request.provider !== "mymemory") throw Error("configure");
  const response = await fetch(request.url, {
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw Error(response.status === 429 ? "quota" : "network");
  return response.json();
}
const recentConversation = createRecentConversation();
export function clearTranslationConversation() { recentConversation.clear(); translationQueue.reset(); }
export const translationQueue = createTranslationQueue({
  diagnostic: ({ action, outcome, text, translation, ...data }) => recordOperation('translation', action, outcome, data, { text, translation }),
  settings: () => useTranslation.getState().settings,
  cached: (key) => useTranslation.getState().results[key],
  conversation: event => isLlm(useTranslation.getState().settings.provider) ? recentConversation.select(event) : undefined,
  translate: (text, target, settings, emotes, context, conversation, diagnostic) =>
    translateText(
      text,
      target,
      settings,
      translationTransport,
      emotes,
      context,
      conversation,
      diagnostic,
    ),
  save: (result) =>
    useTranslation.setState((state) => {
      return {
        results: retainTranslationResults({
          ...state.results,
          [result.key]: result,
        }),
        error: (isTranslationLanguageError(state.error) || isTranslationResultError(state.error)) ? state.error : "",
      };
    }),
  status: (pending, error, limitedUntil = 0) =>
    useTranslation.setState((state) =>
      pending === state.pending &&
      limitedUntil === state.limitedUntil &&
      (!error || error === state.error)
        ? state
        : { pending, error: error ?? state.error, limitedUntil },
    ),
});
export function translationSnapshot(events?: readonly DanmakuEvent[]) {
  const state = useTranslation.getState();
  if (!events) return state;
  const keys = new Set(events.map(translationEventKey));
  for (const event of events)
    for (const field of eventTranslationFields(event))
      if (field.shared) keys.add(translationEventKey(fieldEvent(event, field)));
  return {
    ...state,
    results: Object.fromEntries(
      Object.entries(state.results).filter(([, result]) =>
        keys.has(result.eventKey),
      ),
    ),
  };
}
export async function initializeTranslationRuntime(isHost: boolean) {
  host = isHost;
  if (!isTauri()) return;
  if (host) {
    try {
      storage = await (
        await import("../appData.ts")
      ).load("translation.json", { defaults: {}, autoSave: false });
      const stored = await storage.get<TranslationSettings>("settings");
      const settings = stored
        ? {
            ...stored,
            outputs: Object.fromEntries(
              ["main", "display", "obs", "review"]
                .filter(
                  (output) => stored.outputs?.[output as TranslationOutput],
                )
                .map((output) => [
                  output,
                  {
                    language: stored.target,
                    mode: stored.outputs[output as TranslationOutput]!.mode,
                  },
                ]),
            ),
          }
        : undefined;
      if (settings) Reflect.deleteProperty(settings, "separateWindows");
      const results = await storage.get<TranslationState["results"]>("results");
      useTranslation.setState((state) => ({
        settings: { ...state.settings, ...settings },
        results: retainTranslationResults(results ?? {}),
      }));
    } catch {
      useTranslation.setState({ error: "storage" });
    }
    stops.push(
      await listen<DanmakuEvent>("translation:username", ({ payload }) => {
        void requestUsernamePronunciation(payload);
      }),
    );
    stops.push(
      await listen(
        "translation:ready",
        () => void emit("translation:state", translationSnapshot()),
      ),
    );
    stops.push(
      await listen<{
        event: DanmakuEvent;
        output: TranslationOutput;
        speak?: boolean;
        refresh?: boolean;
      }>("translation:request", ({ payload }) => {
        void requestTranslation(
          payload.event,
          payload.output,
          payload.speak,
          payload.refresh,
        );
      }),
    );
    stops.push(
      useTranslation.subscribe((state, previous) => {
        const update: TranslationUpdate = {
          settings: state.settings,
          pending: state.pending,
          limitedUntil: state.limitedUntil,
          error: state.error,
          results: state.results === previous.results ? {} : Object.fromEntries(
            Object.entries(state.results).filter(
              ([key, value]) => previous.results[key] !== value,
            ),
          ),
          removed: state.results === previous.results ? [] : Object.keys(previous.results).filter(
            (key) => !state.results[key],
          ),
        };
        void emit("translation:update", update);
        if (
          state.settings === previous.settings &&
          state.results === previous.results
        )
          return;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          void persistTranslation();
        }, 300);
      }),
    );
  } else {
    stops.push(
      await listen<TranslationState>("translation:state", ({ payload }) =>
        useTranslation.setState(payload),
      ),
    );
    stops.push(
      await listen<TranslationUpdate>("translation:update", ({ payload }) =>
        useTranslation.setState((state) => {
          const changed = payload.removed.length > 0 || Object.keys(payload.results).length > 0;
          const results = changed ? { ...state.results, ...payload.results } : state.results;
          for (const key of payload.removed) delete results[key];
          return {
            settings: payload.settings,
            pending: payload.pending,
            limitedUntil: payload.limitedUntil,
            error: payload.error,
            results,
          };
        }),
      ),
    );
    await emitTo("main", "translation:ready", {});
  }
}
export async function persistTranslation() {
  if (!storage) return;
  const { settings, results } = useTranslation.getState();
  try {
    await storage.set("settings", settings);
    await storage.set("results", results);
    await storage.save();
  } catch {
    useTranslation.setState({ error: "storage" });
  }
}
export function acceptTranslationEvent(
  event: DanmakuEvent,
  output: TranslationOutput = "main",
) {
  if (!host) return;
  observeTranslationRemoval(event);
  recentConversation.record(event);
  if (!isTranslatableEvent(event)) return;
  if (event.danmuDeleted || event.scDeleted) {
    translationQueue.remove(event);
    return;
  }
  const settings = useTranslation.getState().settings;
  if (!automaticTranslationEnabled(settings, event)) return;
  const display = translationDisplay(settings, output);
  const targets = new Set<string>();
  if (display.mode !== "original") targets.add(display.language);
  if (output === "main" && settings.speech === "translated")
    targets.add(settings.target);
  for (const target of targets) {
    if (settings.enabled && !translationText(event))
      markEventTranslation(event, target);
    if (translationText(event)) void translationQueue.request(event, target);
    for (const field of eventTranslationFields(event))
      void translationQueue.request(fieldEvent(event, field), target);
  }
}
export function observeTranslationRemoval(event: DanmakuEvent) {
  if (event.scDeleteIds?.length) recentConversation.removeIds(event.roomId, event.scDeleteIds);
  if (event.recallTarget) recentConversation.removeIds(event.roomId, [event.recallTarget]);
  if (event.danmuDeleted || event.scDeleted) recentConversation.removeIds(event.roomId, [event.id]);
  if (event.scDeleteIds?.length)
    translationQueue.removeIds(event.roomId, event.scDeleteIds);
  if (event.recallTarget)
    translationQueue.removeIds(event.roomId, [event.recallTarget]);
  if (event.danmuDeleted || event.scDeleted) translationQueue.remove(event);
}
function translationRequestIsCurrent(settings: TranslationSettings): boolean {
  const current = useTranslation.getState().settings;
  return current.target === settings.target && translationConfigKey(current) === translationConfigKey(settings);
}
export async function requestTranslation(
  event: DanmakuEvent,
  output = currentTranslationOutput(),
  speak = false,
  refresh = false,
) {
  if (
    !translationText(event) &&
    !eventTranslationFields(event).length &&
    !isTranslatableEvent(event)
  )
    return;
  if (isTauri() && !host) {
    await emitTo("main", "translation:request", {
      event,
      output,
      speak,
      refresh,
    });
    return;
  }
  translationQueue.clearReportedErrors();
  useTranslation.setState({ error: "" });
  const settings = useTranslation.getState().settings;
  const target = translationDisplay(settings, output).language;
  if (!translationText(event)) {
    await requestEventFields(event, target, refresh, true);
    if (!translationRequestIsCurrent(settings)) return;
    if (speak) {
      const { voiceController } = await import("../voice/voiceRuntime.ts");
      const state=useTranslation.getState();
      const failed=eventTranslationFields(event).some(field=>!fieldTranslation(event,field,state,target));
      const prepared=failed ? {...event,voiceLanguage:'zh-CN' as const} : translatedVoiceEvent(event,target);
      if(prepared) voiceController.speakEvent(prepared);
    }
    return;
  }
  const result = await translationQueue.request(event, target, true, refresh);
  if (translationQueue.isRemoved(event) || !translationRequestIsCurrent(settings)) return;
  if (!result) {
    if (isTauri()) await emit("translation:open", {});
    return;
  }
  if (speak) {
    const { voiceController } = await import("../voice/voiceRuntime.ts");
    const prepared=translatedVoiceEvent(event,target,result.text);
    if(prepared) voiceController.speakEvent(prepared);
  }
}
export function eventWithTranslation(
  event: DanmakuEvent,
  text: string,
): DanmakuEvent {
  return {
    ...event,
    text,
    emotes: undefined,
    emoticon: undefined,
    ...(event.sc ? { sc: { ...event.sc, message: text } } : {}),
  };
}
export async function translateVoiceEvent(
  event: DanmakuEvent,
): Promise<DanmakuEvent | undefined> {
  const settings = useTranslation.getState().settings;
  if (!settings.enabled || settings.speech !== "translated") return event;
  const translateForSpeech = automaticTranslationEnabled(
    settings,
    event,
  );
  if (!translationText(event)) {
    if (!isTranslatableEvent(event)) return event;
    if (translateForSpeech) await requestEventFields(event, settings.target);
    else if (
      !useTranslation.getState().results[
        eventTranslationMarkerKey(event, settings.target, settings)
      ]
    )
      return event;
    const state=useTranslation.getState();
    if (!translationRequestIsCurrent(settings) || state.settings.speech !== "translated") return undefined;
    if(eventTranslationFields(event).some(field=>!fieldTranslation(event,field,state,settings.target))) return event;
    return translatedVoiceEvent(event,settings.target);
  }
  const cached =
    validTranslationResult(useTranslation.getState().results[
      translationKey(event, settings.target, settings)
    ], [event.user?.uname, event.replyTo?.uname, event.broadcaster?.uname, ...Object.keys(event.emotes ?? {})].filter((name): name is string => Boolean(name)));
  const result =
    cached ??
    (translateForSpeech
      ? await translationQueue.request(event, settings.target, false)
      : undefined);
  if (translationQueue.isRemoved(event) || !translationRequestIsCurrent(settings) || useTranslation.getState().settings.speech !== "translated") return undefined;
  return result ? translatedVoiceEvent(event,settings.target,result.text) : event;
}
/** 保留事件类别，仅投影需要播报的字段。 */
export function translatedVoiceEvent(event: DanmakuEvent, target: string, text?: string): VoiceEvent | undefined {
  if(!(VOICE_LANGUAGES as readonly string[]).includes(target)) return undefined;
  const language=target as VoiceLanguage;
  if(resolveTemplate(useVoiceSettings.getState(),language,templateKeyForEvent(event)).status!=="ready") {
    useTranslation.setState({error:"templateUnavailable"});
    return undefined;
  }
  if(text !== undefined) return {...eventWithTranslation(event,text),voiceLanguage:language};
  const state=useTranslation.getState();
  const view={...state,settings:{...state.settings,enabled:true,target,outputs:{main:{language:target,mode:"translated" as const}}}};
  const projected=projectEventFields(event,view,"main");
  return {...projected,voiceLanguage:language,voiceContent:eventSpeech(event,state,target)};
}

if (import.meta.hot)
  import.meta.hot.dispose(() => {
    stops.splice(0).forEach((stop) => stop());
    translationQueue.reset();
    recentConversation.clear();
    if (saveTimer) clearTimeout(saveTimer);
    void persistTranslation();
  });

export async function requestUsernamePronunciation(event: DanmakuEvent) {
  if (!event.user?.uname?.trim()) return;
  if (isTauri() && !host) {
    await emitTo("main", "translation:username", event);
    return;
  }
  const { voiceController } = await import("../voice/voiceRuntime.ts");
  voiceController.speakEvent(event, "username");
}

export function isTranslatableEvent(event: DanmakuEvent): boolean {
  if (event.msgType === MsgType.Danmu || event.msgType === MsgType.SuperChat)
    return Boolean(translationText(event));
  return [
    MsgType.Gift,
    MsgType.GuardBuy,
    MsgType.AnchorLotStart,
    MsgType.AnchorLotAward,
    MsgType.RedPocketStart,
    MsgType.RedPocketWinner,
    MsgType.GuardHonor,
    MsgType.Interact,
    MsgType.EntryEffect,
    MsgType.RoomBlock,
    MsgType.RoomSilent,
    MsgType.AdminChange,
    MsgType.RoomChange,
    MsgType.LiveStart,
    MsgType.LiveEnd,
    MsgType.Warning,
    MsgType.CutOff,
    MsgType.RoomLock,
  ].includes(event.msgType);
}
function markEventTranslation(event: DanmakuEvent, target: string) {
  const state = useTranslation.getState(),
    key = eventTranslationMarkerKey(event, target, state.settings);
  if (state.results[key]) return;
  const result = {
    key,
    eventKey: translationEventKey(event),
    source: "",
    target,
    text: "",
    createdAt: Date.now(),
  };
  useTranslation.setState({
    results: retainTranslationResults({ ...state.results, [key]: result }),
  });
}
async function requestEventFields(
  event: DanmakuEvent,
  target: string,
  refresh = false,
  userRequest = false,
) {
  markEventTranslation(event, target);
  await Promise.all(
    eventTranslationFields(event).map((field) =>
      !refresh &&
      fieldTranslation(event, field, useTranslation.getState(), target)
        ? Promise.resolve()
        : translationQueue.request(
            fieldEvent(event, refresh ? { ...field, shared: false } : field),
            target,
            true,
            refresh,
          ),
    ),
  );
  if (userRequest && useTranslation.getState().error && isTauri())
    await emit("translation:open", {});
}
