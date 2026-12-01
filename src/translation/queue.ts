import type { DanmakuEvent } from '../protocol/types.ts';
import { detectTranslationLanguage, sameTranslationLanguage, translationConfigKey, translationEventKey, translationKey, translationText, type TranslationSettings, type TranslationResult } from './model.ts';

interface Job { event: DanmakuEvent; target: string; key: string; settings: TranslationSettings; manual: boolean; queuedAt: number; generation: number; resolve: (result?: TranslationResult) => void }
export function createTranslationQueue(deps: {
  settings(): TranslationSettings;
  cached(key: string): TranslationResult | undefined;
  translate(text: string, target: string, settings: TranslationSettings, emotes: string[]): Promise<string>;
  save(result: TranslationResult): void;
  status(pending: number, error?: string): void;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const jobs: Job[] = [];
  const requests = new Map<string, Promise<TranslationResult | undefined>>();
  const removed = new Set<string>();
  let active = 0, generation = 0;
  async function pump() {
    while (active < 2 && jobs.length) {
      const job = jobs.shift()!;
      if ((!job.manual && (!deps.settings().enabled || now() - job.queuedAt > 30_000)) || removed.has(translationEventKey(job.event))) {
        requests.delete(job.key); job.resolve(); continue;
      }
      active++;
      deps.status(active + jobs.length);
      void deps.translate(translationText(job.event), job.target, job.settings, Object.keys(job.event.emotes ?? {})).then(text => {
        if (generation !== job.generation || removed.has(translationEventKey(job.event)) || translationConfigKey(deps.settings()) !== translationConfigKey(job.settings)) return undefined;
        const result = { key: job.key, eventKey: translationEventKey(job.event), source: translationText(job.event), target: job.target, text, createdAt: now() };
        deps.save(result);
        return result;
      }).then(job.resolve).catch(error => {
        deps.status(active + jobs.length, error instanceof Error ? error.message : String(error));
        job.resolve();
      }).finally(() => { active--; requests.delete(job.key); deps.status(active + jobs.length); void pump(); });
    }
    deps.status(active + jobs.length);
  }
  return {
    request(event: DanmakuEvent, target: string, manual = false): Promise<TranslationResult | undefined> {
      const settings = deps.settings();
      const text = translationText(event);
      if (!text || (!manual && !settings.enabled)) return Promise.resolve(undefined);
      const source = settings.source === 'auto' ? detectTranslationLanguage(text) : settings.source;
      if (!manual && source && sameTranslationLanguage(source, target)) return Promise.resolve(undefined);
      const key = translationKey(event, target, settings);
      const cached = deps.cached(key);
      if (cached) return Promise.resolve(cached);
      if (requests.has(key)) return requests.get(key)!;
      if (jobs.length >= 100) { deps.status(active + jobs.length, 'queueFull'); return Promise.resolve(undefined); }
      const promise = new Promise<TranslationResult | undefined>(resolve => jobs.push({ event, target, key, settings: { ...settings }, manual, queuedAt: now(), generation, resolve }));
      requests.set(key, promise);
      void pump();
      return promise;
    },
    remove(event: DanmakuEvent) { removed.add(translationEventKey(event)); },
    reset() {
      generation++;
      for (const job of jobs.splice(0)) { requests.delete(job.key); job.resolve(); }
      removed.clear();
      deps.status(active);
    },
  };
}
