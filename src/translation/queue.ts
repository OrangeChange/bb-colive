import type { TranslationConversation } from "./conversation.ts";
import { validTranslationResult, translationResultIssue, isTranslationResultError } from "./resultValidation.ts";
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
  event: TranslationInput;
  target: string;
  key: string;
  settings: TranslationSettings;
  manual: boolean;
  conversation?: TranslationConversation;
  queuedAt: number;
  generation: number;
  resolve: (result?: TranslationResult) => void;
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
  ): Promise<string>;
  save(result: TranslationResult): void;
  status(pending: number, error?: string, limitedUntil?: number): void;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const jobs: Job[] = [];
  const requests = new Map<string, Promise<TranslationResult | undefined>>();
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
        requests.delete(job.key);
        job.resolve();
        continue;
      }
      active++;
      report();
      const references = job.conversation?.references.filter(reference => !removed.has(reference.eventKey) && !removedIds.has(JSON.stringify([job.event.roomId, reference.eventId])));
      const conversation = references?.length ? {...job.conversation!, references} : undefined;
      void deps
        .translate(
          translationText(job.event),
          job.target,
          job.settings,
          [
            ...new Set(
              [
                ...Object.keys(job.event.emotes ?? {}),
                job.event.user?.uname,
                job.event.replyTo?.uname,
                job.event.broadcaster?.uname,
              ].filter((name): name is string => Boolean(name)),
            ),
          ],
          job.event.translationContext,
          conversation,
        )
        .then((text) => {
          if (
            generation !== job.generation ||
            isRemoved(job.event) ||
            deps.settings().target !== job.settings.target ||
            translationConfigKey(deps.settings()) !==
              translationConfigKey(job.settings)
          )
            return undefined;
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
          return result;
        })
        .then((result) => {
          requests.delete(job.key);
          job.resolve(result);
        })
        .catch((error) => {
          requests.delete(job.key);
          if (
            generation !== job.generation ||
            translationConfigKey(deps.settings()) !==
              translationConfigKey(job.settings) ||
            deps.settings().target !== job.settings.target
          ) {
            job.resolve();
            return;
          }
          const code = error instanceof Error ? error.message : String(error);
          if (isTranslationResultError(code)) {
            failedResults.set(job.key, code);
            if (failedResults.size > 5000) failedResults.delete(failedResults.keys().next().value!);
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
      )
        return Promise.resolve(undefined);
      const source =
        settings.source === "auto"
          ? detectTranslationLanguage(
              protectTranslationTokens(text, Object.keys(event.emotes ?? {}))
                .text,
            )
          : settings.source;
      if (!manual && source && sameTranslationLanguage(source, target))
        return Promise.resolve(undefined);
      const key = translationKey(event, target, settings);
      const cached = deps.cached(key);
      const existing = validTranslationResult(cached, [event.user?.uname, event.replyTo?.uname, event.broadcaster?.uname, ...Object.keys(event.emotes ?? {})].filter((name): name is string => Boolean(name)));
      if (existing && !refresh) return Promise.resolve(existing);
      if (!manual && !refresh && (cached || failedResults.has(key))) {
        const issue = cached ? (translationResultIssue(cached.source, cached.text, cached.target) ?? "tokens") : failedResults.get(key)!;
        if (!reportedErrors.has(issue)) { reportedErrors.add(issue); report(issue); }
        return Promise.resolve(undefined);
      }
      if (!(CORE_TRANSLATION_LANGUAGES as readonly string[]).includes(target)) {
        report(`languagePair|${settings.provider}|${settings.source}|${target}`);
        return Promise.resolve(undefined);
      }
      if (requests.has(key)) return requests.get(key)!;
      if (jobs.length >= 100) {
        report("queueFull");
        return Promise.resolve(undefined);
      }
      const promise = new Promise<TranslationResult | undefined>((resolve) =>
        jobs.push({
          event,
          target,
          key,
          settings: { ...settings },
          manual,
          conversation: event.translationContext ? undefined : deps.conversation?.(event),
          queuedAt: now(),
          generation,
          resolve,
        }),
      );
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
    reset() {
      generation++;
      reportedErrors.clear();
      limitedUntil = 0;
      for (const job of jobs.splice(0)) {
        requests.delete(job.key);
        job.resolve();
      }
      removed.clear();
      removedIds.clear();
      report();
    },
  };
}
