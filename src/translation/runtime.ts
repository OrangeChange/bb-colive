import { invoke, isTauri } from '@tauri-apps/api/core';
import { emit, emitTo, listen } from '@tauri-apps/api/event';
import type { DanmakuEvent } from '../protocol/types.ts';
import { createTranslationQueue } from './queue.ts';
import { translateText, type TranslationHttpRequest } from './providers.ts';
import { translationDisplay, translationEventKey, translationText, type TranslationOutput, type TranslationSettings } from './model.ts';
import { currentTranslationOutput, findTranslation, useTranslation, type TranslationState } from './store.ts';

let host = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let storage: Awaited<ReturnType<typeof import('@tauri-apps/plugin-store').load>> | undefined;
const stops: (() => void)[] = [];
type TranslationUpdate = Omit<TranslationState, 'results'> & { results: TranslationState['results']; removed: string[] };
export async function translationTransport(request: TranslationHttpRequest): Promise<unknown> {
  if (isTauri()) return invoke('translation_request', { request });
  if (request.provider !== 'mymemory') throw Error('configure');
  const response = await fetch(request.url, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw Error(response.status === 429 ? 'quota' : 'network');
  return response.json();
}
export const translationQueue = createTranslationQueue({
  settings: () => useTranslation.getState().settings,
  cached: key => useTranslation.getState().results[key],
  translate: (text, target, settings, emotes) => translateText(text, target, settings, translationTransport, emotes),
  save: result => useTranslation.setState(state => {
    const results = { ...state.results, [result.key]: result };
    const keys = Object.keys(results);
    for (const key of keys.slice(0, Math.max(0, keys.length - 5000))) delete results[key];
    return { results };
  }),
  status: (pending, error) => useTranslation.setState(state => ({ pending, error: error ?? state.error })),
});
export function translationSnapshot(events?: readonly DanmakuEvent[]) {
  const state = useTranslation.getState();
  if (!events) return state;
  const keys = new Set(events.map(translationEventKey));
  return { ...state, results: Object.fromEntries(Object.entries(state.results).filter(([, result]) => keys.has(result.eventKey))) };
}
export async function initializeTranslationRuntime(isHost: boolean) {
  host = isHost;
  if (!isTauri()) return;
  if (host) {
    storage = await (await import('@tauri-apps/plugin-store')).load('translation.json', { defaults: {}, autoSave: false });
    const settings = await storage.get<TranslationSettings>('settings');
    const results = await storage.get<TranslationState['results']>('results');
    useTranslation.setState(state => ({ settings: { ...state.settings, ...settings }, results: results ?? {} }));
    stops.push(await listen('translation:ready', () => void emit('translation:state', translationSnapshot())));
    stops.push(await listen<{ event: DanmakuEvent; output: TranslationOutput; speak?: boolean }>('translation:request', ({ payload }) => {
      void requestTranslation(payload.event, payload.output, payload.speak);
    }));
    stops.push(useTranslation.subscribe((state, previous) => {
      const update: TranslationUpdate = { settings:state.settings, pending:state.pending, error:state.error,
        results: Object.fromEntries(Object.entries(state.results).filter(([key,value]) => previous.results[key] !== value)),
        removed: Object.keys(previous.results).filter(key => !state.results[key]),
      };
      void emit('translation:update', update);
      if (state.settings === previous.settings && state.results === previous.results) return;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { void persistTranslation(); }, 300);
    }));
  } else {
    stops.push(await listen<TranslationState>('translation:state', ({ payload }) => useTranslation.setState(payload)));
    stops.push(await listen<TranslationUpdate>('translation:update', ({ payload }) => useTranslation.setState(state => {
      const results = { ...state.results, ...payload.results };
      for (const key of payload.removed) delete results[key];
      return { settings:payload.settings, pending:payload.pending, error:payload.error, results };
    })));
    await emitTo('main', 'translation:ready', {});
  }
}
export async function persistTranslation() {
  if (!storage) return;
  const { settings, results } = useTranslation.getState();
  try { await storage.set('settings', settings); await storage.set('results', results); await storage.save(); }
  catch { useTranslation.setState({ error: 'storage' }); }
}
export function acceptTranslationEvent(event: DanmakuEvent, output: TranslationOutput = 'main') {
  if (!host) return;
  if (event.danmuDeleted || event.scDeleted) { translationQueue.remove(event); return; }
  const settings = useTranslation.getState().settings;
  const targets = new Set([settings.target, ...Object.values(settings.outputs).filter(value => value.mode !== 'original').map(value => value.language)]);
  if (output === 'obs') targets.add(translationDisplay(settings, 'obs').language);
  for (const target of targets) void translationQueue.request(event, target);
}
export async function requestTranslation(event: DanmakuEvent, output = currentTranslationOutput(), speak = false) {
  if (!translationText(event)) return;
  if (isTauri() && !host) { await emitTo('main', 'translation:request', { event, output, speak }); return; }
  useTranslation.setState({ error: '' });
  const target = translationDisplay(useTranslation.getState().settings, output).language;
  const result = await translationQueue.request(event, target, true);
  if (!result) { if (isTauri()) await emit('translation:open', {}); return; }
  if (speak) {
    const { voiceController } = await import('../voice/voiceRuntime.ts');
    voiceController.speakEvent(eventWithTranslation(event, result.text));
  }
}
export function eventWithTranslation(event: DanmakuEvent, text: string): DanmakuEvent {
  return { ...event, text, emotes: undefined, emoticon: undefined, ...(event.sc ? { sc: { ...event.sc, message: text } } : {}) };
}
export async function translateVoiceEvent(event: DanmakuEvent): Promise<DanmakuEvent> {
  const settings = useTranslation.getState().settings;
  if (settings.speech !== 'translated' || !translationText(event)) return event;
  const cached = findTranslation(event);
  const result = cached ?? await translationQueue.request(event, settings.target, true);
  return result ? eventWithTranslation(event, result.text) : event;
}
if (import.meta.hot) import.meta.hot.dispose(() => {
  stops.splice(0).forEach(stop => stop());
  translationQueue.reset();
  if (saveTimer) clearTimeout(saveTimer);
  void persistTranslation();
});
