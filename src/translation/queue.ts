import type { TranslationConversation } from "./conversation.ts";
import {
  validTranslationResult,
  translationResultIssue,
  isTranslationResultError,
} from "./resultValidation.ts";
import type { TranslationInput, TranslationContext } from "./model.ts";
import {
  protectTranslationTokens,
  automaticTranslationEnabled,
  CORE_TRANSLATION_LANGUAGES,
  detectTranslationLanguage,
  sameTranslationLanguage,
  translationConfigKey,
  translationEventKey,
  translationKey,
  translationText,
  type TranslationSettings,
  type TranslationResult,
} from "./model.ts";

interface Job {
  requestId: string;
  event: TranslationInput;
  target: string;
  key: string;
  settings: TranslationSettings;
  manual: boolean;
  refresh: boolean;
  conversation?: TranslationConversation;
  queuedAt: number;
  generation: number;
  resolve: (result?: TranslationResult) => void;
  request?: Promise<TranslationResult | undefined>;
}
export interface TranslationDiagnostic {
  action: string; outcome: string; eventId: string; roomId: number; target: string;
  requestId?: string;
  durationMs?: number; errorClass?: string; text?: string; translation?: string;
}
export function createTranslationQueue(deps: {
  settings(): TranslationSettings;
  cached(key: string): TranslationResult | undefined;
  conversation?(event: TranslationInput): TranslationConversation | undefined;
  translate(
    text: string,
    target: string,
    settings: TranslationSettings,
    emotes: string[],
    context?: TranslationContext,
    conversation?: TranslationConversation,
    diagnostic?: { eventId: string; requestId: string; roomId: number },
  ): Promise<string>;
  save(result: TranslationResult): void;
  status(pending: number, error?: string, limitedUntil?: number): void;
  now?: () => number;
  diagnostic?: (record: TranslationDiagnostic) => void;
}) {
  const now = deps.now ?? Date.now;
  let requestSequence = 0;
  const trace = (event: TranslationInput, target: string, action: string, outcome: string, data: Partial<TranslationDiagnostic> = {}) => {
    try { deps.diagnostic?.({ action, outcome, eventId: event.reactKey ?? event.id, roomId: event.roomId, target, ...data }); } catch { /* diagnostics must not interrupt translation */ }
  };
  const jobs: Job[] = [];
  const requests = new Map<string, Promise<TranslationResult | undefined>>();
  const recent = new Map<string, { text: string; createdAt: number }>();
  const shared = new Map<string, Promise<string>>();
  const cacheStats = { localHits: 0, sharedHits: 0 };
  const failedResults = new Map<string, string>();
  const removed = new Set<string>();
  const removedIds = new Set<string>();
  const isRemoved = (event: TranslationInput) =>
    removed.has(translationEventKey(event)) ||
    removedIds.has(JSON.stringify([event.roomId, event.id]));
  const reportedErrors = new Set<string>();
  let activeConfig = "";
  let active = 0,
    generation = 0,
    limitedUntil = 0;
  function report(error?: string) {
    if (limitedUntil <= now()) limitedUntil = 0;
    deps.status(active + jobs.length, error, limitedUntil);
  }
  function translate(job: Job, conversation?: TranslationConversation) {
    const text = translationText(job.event);
    const emotes = [
      ...new Set(
        [
          ...Object.keys(job.event.emotes ?? {}),
          job.event.user?.uname,
          job.event.replyTo?.uname,
          job.event.broadcaster?.uname,
        ].filter((name): name is string => Boolean(name)),
      ),
    ];
    const key = JSON.stringify([
      job.event.roomId,
      translationConfigKey(job.settings),
      job.target,
      text,
      job.event.translationContext,
      emotes,
      conversation && {
        speaker: conversation.speaker,
        replying_to: conversation.replying_to,
        references: conversation.references.map(
          ({ speaker, name, text, hint, repetitions, seconds_before }) => ({
            speaker,
            name,
            text,
            hint,
            repetitions,
            seconds_before,
          }),
        ),
      },
    ]);
    for (const [key, entry] of recent)
      if (now() - entry.createdAt >= 60_000) recent.delete(key);
    if (!job.refresh) {
      const cached = recent.get(key);
      if (cached) {
        cacheStats.localHits++;
        trace(job.event, job.target, 'cache', 'hit');
        return Promise.resolve(cached.text);
      }
      const pending = shared.get(key);
      if (pending) {
        cacheStats.sharedHits++;
        trace(job.event, job.target, 'cache', 'shared');
        return pending;
      }
    }
    trace(job.event, job.target, 'request', 'started', { durationMs: now() - job.queuedAt });
    const pending = deps
      .translate(
        text,
        job.target,
        job.settings,
        emotes,
        job.event.translationContext,
        conversation,
        { eventId: job.event.reactKey ?? job.event.id, requestId: job.requestId, roomId: job.event.roomId },
      )
      .then((value) => {
        if (
          generation === job.generation &&
          !isRemoved(job.event) &&
          !translationResultIssue(text, value, job.target)
        ) {
          recent.delete(key);
          recent.set(key, { text: value, createdAt: now() });
          if (recent.size > 500) recent.delete(recent.keys().next().value!);
        }
        return value;
      })
      .finally(() => {
        if (shared.get(key) === pending) shared.delete(key);
      });
    if (!job.refresh) shared.set(key, pending);
    return pending;
  }
  function forget(job: Job) {
    if (requests.get(job.key) === job.request) requests.delete(job.key);
  }
  async function pump() {
    while (active < 2 && jobs.length) {
      const job = jobs.shift()!;
      if (
        (!job.manual &&
          (!automaticTranslationEnabled(deps.settings(), job.event) ||
            now() < limitedUntil ||
            now() - job.queuedAt > 30_000)) ||
        isRemoved(job.event) ||
        translationConfigKey(deps.settings()) !==
          translationConfigKey(job.settings)
      ) {
        trace(job.event, job.target, 'queue', 'cancelled');
        forget(job);
        job.resolve();
        continue;
      }
      active++;
      report();
      const references = job.conversation?.references.filter(
        (reference) =>
          !removed.has(reference.eventKey) &&
          !removedIds.has(
            JSON.stringify([job.event.roomId, reference.eventId]),
          ),
      );
      const conversation = references?.length
        ? { ...job.conversation!, references }
        : undefined;
      void translate(job, conversation)
        .then((text) => {
          if (
            generation !== job.generation ||
            isRemoved(job.event) ||
            deps.settings().target !== job.settings.target ||
            translationConfigKey(deps.settings()) !==
              translationConfigKey(job.settings)
          ) {
            trace(job.event, job.target, 'complete', 'cancelled');
            return undefined;
          }
          const result = {
            key: job.key,
            eventKey: translationEventKey(job.event),
            source: translationText(job.event),
            target: job.target,
            text,
            createdAt: now(),
          };
          failedResults.delete(job.key);
          reportedErrors.clear();
          deps.save(result);
          trace(job.event, job.target, 'complete', 'success', { durationMs: now() - job.queuedAt, text: result.source, translation: text });
          return result;
        })
        .then((result) => {
          forget(job);
          job.resolve(result);
        })
        .catch((error) => {
          forget(job);
          if (
            generation !== job.generation ||
            translationConfigKey(deps.settings()) !==
              translationConfigKey(job.settings) ||
            deps.settings().target !== job.settings.target
          ) {
            trace(job.event, job.target, 'complete', 'cancelled');
            job.resolve();
            return;
          }
          const code = error instanceof Error ? error.message : String(error);
          trace(job.event, job.target, 'complete', 'failure', { errorClass: code.split('|')[0], durationMs: now() - job.queuedAt });
          if (isTranslationResultError(code)) {
            failedResults.set(job.key, code);
            if (failedResults.size > 5000)
              failedResults.delete(failedResults.keys().next().value!);
          }
          if (code === "quota") limitedUntil = now() + 60_000;
          if (!reportedErrors.has(code)) {
            reportedErrors.add(code);
            report(code);
          }
          job.resolve();
        })
        .finally(() => {
          active--;
          report();
          void pump();
        });
    }
    report();
  }
  return {
    request(
      event: TranslationInput,
      target: string,
      manual = false,
      refresh = false,
    ): Promise<TranslationResult | undefined> {
      const settings = deps.settings();
      const config = JSON.stringify([
        translationConfigKey(settings),
        target,
        settings.enabled,
      ]);
      if (config !== activeConfig) {
        activeConfig = config;
        reportedErrors.clear();
        limitedUntil = 0;
      }
      const text = translationText(event);
      if (
        !text ||
        isRemoved(event) ||
        (!manual &&
          (!automaticTranslationEnabled(settings, event) ||
            now() < limitedUntil))
      ) {
        trace(event, target, 'eligibility', 'filtered');
        return Promise.resolve(undefined);
      }
      const source =
        settings.source === "auto"
          ? detectTranslationLanguage(
              protectTranslationTokens(text, Object.keys(event.emotes ?? {}))
                .text,
            )
          : settings.source;
      if (!manual && source && sameTranslationLanguage(source, target)) {
        trace(event, target, 'eligibility', 'same-language');
        return Promise.resolve(undefined);
      }
      const key = translationKey(event, target, settings);
      const cached = deps.cached(key);
      const existing = validTranslationResult(
        cached,
        [
          event.user?.uname,
          event.replyTo?.uname,
          event.broadcaster?.uname,
          ...Object.keys(event.emotes ?? {}),
        ].filter((name): name is string => Boolean(name)),
      );
      if (existing && !refresh) { trace(event, target, 'cache', 'hit'); return Promise.resolve(existing); }
      if (!manual && !refresh && (cached || failedResults.has(key))) {
        const issue = cached
          ? (translationResultIssue(
              cached.source,
              cached.text,
              cached.target,
            ) ?? "tokens")
          : failedResults.get(key)!;
        if (!reportedErrors.has(issue)) {
          reportedErrors.add(issue);
          report(issue);
        }
        return Promise.resolve(undefined);
      }
      if (!(CORE_TRANSLATION_LANGUAGES as readonly string[]).includes(target)) {
        report(
          `languagePair|${settings.provider}|${settings.source}|${target}`,
        );
        return Promise.resolve(undefined);
      }
      if (requests.has(key)) return requests.get(key)!;
      if (jobs.length >= 100) {
        trace(event, target, 'queue', 'failure', { errorClass: 'queueFull' });
        report("queueFull");
        return Promise.resolve(undefined);
      }
      let job!: Job;
      const promise = new Promise<TranslationResult | undefined>((resolve) => {
        job = {
          requestId: `translation-${generation}-${++requestSequence}`,
          event,
          target,
          key,
          settings: { ...settings },
          manual,
          refresh,
          conversation: event.translationContext
            ? undefined
            : deps.conversation?.(event),
          queuedAt: now(),
          generation,
          resolve,
        };
      });
      job.request = promise;
      jobs.push(job);
      trace(event, target, 'queue', 'queued');
      requests.set(key, promise);
      void pump();
      return promise;
    },
    remove(event: TranslationInput) {
      removed.add(translationEventKey(event));
      if (removed.size > 5000) removed.delete(removed.values().next().value!);
    },
    removeIds(roomId: number, ids: string[]) {
      for (const id of ids) removedIds.add(JSON.stringify([roomId, id]));
      while (removedIds.size > 5000)
        removedIds.delete(removedIds.values().next().value!);
    },
    isRemoved,
    clearReportedErrors() {
      reportedErrors.clear();
    },
    cacheStats() {
      return { ...cacheStats, entries: recent.size };
    },
    reset() {
      generation++;
      recent.clear();
      shared.clear();
      requests.clear();
      reportedErrors.clear();
      limitedUntil = 0;
      for (const job of jobs.splice(0)) {
        trace(job.event, job.target, 'queue', 'cancelled');
        forget(job);
        job.resolve();
      }
      removed.clear();
      removedIds.clear();
      report();
    },
  };
}
