import { detectAll } from "tinyld";
import { Converter } from "opencc-js";
import { eventTerminology } from "./eventTerminology.ts";
import { MsgType, type DanmakuEvent } from "../protocol/types.ts";

export type TranslationContext =
  | "voice-template"
  | "gift-name"
  | "blind-box-name"
  | "prize-name"
  | "participation"
  | "achievement"
  | "system-reason"
  | "system-title"
  | "system-scope"
  | "room-title"
  | "category";
/** 仅供翻译队列使用的展示字段副本，不写入原始事件。 */
export type TranslationInput = DanmakuEvent & {
  translationContext?: TranslationContext;
  translationGroup?: TranslationEventGroup;
};
export const TRANSLATION_EVENT_GROUPS = [
  "chat",
  "superchat",
  "paid",
  "activities",
  "interaction",
  "system",
] as const;
export type TranslationEventGroup = (typeof TRANSLATION_EVENT_GROUPS)[number];
export function translationEventGroup(
  event: TranslationInput,
): TranslationEventGroup | undefined {
  if (event.translationGroup) return event.translationGroup;
  if (event.msgType === MsgType.Danmu) return "chat";
  if (event.msgType === MsgType.SuperChat) return "superchat";
  if (
    [MsgType.Gift, MsgType.GuardBuy, MsgType.GuardHonor].includes(event.msgType)
  )
    return "paid";
  if (
    [
      MsgType.AnchorLotStart,
      MsgType.AnchorLotAward,
      MsgType.RedPocketStart,
      MsgType.RedPocketWinner,
    ].includes(event.msgType)
  )
    return "activities";
  if ([MsgType.Interact, MsgType.EntryEffect].includes(event.msgType))
    return "interaction";
  if (
    [
      MsgType.RoomBlock,
      MsgType.RoomSilent,
      MsgType.AdminChange,
      MsgType.RoomChange,
      MsgType.LiveStart,
      MsgType.LiveEnd,
      MsgType.Warning,
      MsgType.CutOff,
      MsgType.RoomLock,
    ].includes(event.msgType)
  )
    return "system";
}
export function automaticTranslationEnabled(
  settings: TranslationSettings,
  event: TranslationInput,
): boolean {
  const group = translationEventGroup(event);
  return (
    settings.enabled && Boolean(group && settings.autoEvents?.[group] !== false)
  );
}

export type TranslationProvider =
  | "mymemory"
  | "libretranslate"
  | "gemini"
  | "openai"
  | "claude"
  | "deepl"
  | "google"
  | "microsoft"
  | "baidu"
  | "youdao"
  | "caiyun"
  | "http";
export type TranslationMode = "original" | "bilingual" | "translated";
export type TranslationOutput =
  | "main"
  | "display"
  | "gift"
  | "gift-only"
  | "superchat"
  | "guard"
  | "obs"
  | "review";
export interface TranslationDisplay {
  language: string;
  mode: TranslationMode;
}
export interface TranslationReasoningCapability {
  supportedEfforts?: string[] | null;
  mandatory?: boolean;
}
export interface TranslationReasoningProfile {
  control?: string;
  capability?: TranslationReasoningCapability;
}
export interface TranslationOptions {
  reasoningProfiles?: Record<string, TranslationReasoningProfile>;
  apiSource?: "official" | "custom";
  appId?: string;
  region?: string;
  edition?: string;
  project?: string;
  glossaryId?: string;
  styleId?: string;
  useGlossary?: boolean;
  context?: string;
  formality?: string;
  quality?: string;
  category?: string;
  fallback?: boolean;
  profanity?: string;
  suggestedSource?: string;
  domain?: string;
  ignoreCase?: boolean;
  requestTemplate?: string;
  responsePath?: string;
  authHeader?: string;
  authPrefix?: string;
}
export interface TranslationSettings {
  enabled: boolean;
  autoEvents?: Partial<Record<TranslationEventGroup, boolean>>;
  provider: TranslationProvider;
  source: string;
  target: string;
  endpoint: string;
  model: string;
  services?: Partial<
    Record<
      TranslationProvider,
      { endpoint: string; model: string; options?: TranslationOptions }
    >
  >;
  options?: TranslationOptions;
  glossary: string;
  prompt: string;
  outputs: Partial<Record<TranslationOutput, TranslationDisplay>>;
  speech: "original" | "translated";
}
export const DEFAULT_TRANSLATION_SETTINGS: TranslationSettings = {
  enabled: false,
  provider: "mymemory",
  source: "auto",
  target: "zh-CN",
  endpoint: "",
  model: "",
  glossary: "",
  prompt: "",
  outputs: {},
  speech: "translated",
};
export interface TranslationResult {
  key: string;
  eventKey: string;
  source: string;
  target: string;
  text: string;
  createdAt: number;
}
export const CORE_TRANSLATION_LANGUAGES = [
  "zh-CN",
  "zh-TW",
  "en",
  "ja",
  "ko",
] as const;
export const TRANSLATION_LANGUAGES = [
  "zh-CN",
  "zh-TW",
  "en",
  "ja",
  "ko",
  "es",
  "fr",
  "de",
  "ru",
  "pt",
] as const;
export function translationEventKey(event: DanmakuEvent): string {
  return JSON.stringify([
    event.roomId,
    event.dedupe ?? event.id,
    event.ts,
    event.user?.uid,
  ]);
}
export function createTranslationCache(initial: Record<string, TranslationResult>) {
  const sizes = new Map<string, number>();
  let size = 0;
  function add(key: string, value: TranslationResult) {
    const length = JSON.stringify([key, value]).length;
    size += length - (sizes.get(key) ?? 0);
    sizes.set(key, length);
    const removed: string[] = [];
    while (sizes.size > 5000 || size > 4_000_000) {
      const oldest = sizes.keys().next().value!;
      size -= sizes.get(oldest)!;
      sizes.delete(oldest);
      removed.push(oldest);
    }
    return removed;
  }
  for (const [key, value] of Object.entries(initial)) add(key, value);
  return {
    get empty() { return sizes.size === 0; },
    results: Object.fromEntries(Array.from(sizes.keys(), key => [key, initial[key]])),
    change: { results: {} as Record<string, TranslationResult>, removed: [] as string[] },
    put(result: TranslationResult) {
      const removed = add(result.key, result);
      this.results = { ...this.results, [result.key]: result };
      for (const key of removed) delete this.results[key];
      this.change = { results: sizes.has(result.key) ? { [result.key]: result } : {}, removed };
      return this.change;
    },
  };
}
export function retainTranslationResults(results: Record<string, TranslationResult>) {
  return createTranslationCache(results).results;
}
export function translationText(event: DanmakuEvent): string {
  if (event.danmuDeleted || event.scDeleted || event.emoticon) return "";
  if (event.msgType === MsgType.SuperChat)
    return (event.sc?.message ?? event.text ?? "").trim();
  if (event.msgType !== MsgType.Danmu) return "";
  const text = event.text?.trim() ?? "";
  let words = text;
  for (const token of Object.keys(event.emotes ?? {}))
    words = words.split(token).join("");
  return /[\p{L}\p{N}]/u.test(words) ? text : "";
}
export function translationConfigKey(settings: TranslationSettings): string {
  return JSON.stringify([
    settings.provider,
    settings.source,
    settings.endpoint,
    settings.model,
    settings.glossary,
    settings.prompt,
    settings.options,
  ]);
}
export function translationKey(
  event: TranslationInput,
  target: string,
  settings: TranslationSettings,
): string {
  return JSON.stringify([
    translationEventKey(event),
    translationText(event),
    target,
    translationConfigKey(settings),
    ...(event.translationContext
      ? [
          event.translationContext,
          eventTerminology(
            translationText(event),
            target,
            event.translationContext,
            settings.glossary,
          ),
        ]
      : []),
  ]);
}
export function translationDisplay(
  settings: TranslationSettings,
  output: TranslationOutput,
): TranslationDisplay {
  if (["gift", "gift-only", "superchat", "guard"].includes(output))
    output = "display";
  return {
    language: settings.target,
    mode: settings.outputs[output]?.mode ?? "bilingual",
  };
}
let simplified: ReturnType<typeof Converter> | undefined;
export function toSimplified(text: string) {
  return (simplified ??= Converter({ from: "t", to: "cn" }))(text);
}
/** 确定的文字系统优先，短词或混合语种不强行指定来源。 */
export function detectTranslationLanguage(text: string): string | undefined {
  text = text.replace(/__KEEP_\d+__/g, "");
  if (
    /[a-zA-Z]/.test(text) &&
    /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff]/u.test(text)
  )
    return undefined;
  if (/[\u3040-\u30ff]/u.test(text)) return "ja";
  if (/[\uac00-\ud7af]/u.test(text)) return "ko";
  if (/[\u0400-\u04ff]/u.test(text)) return "ru";
  const [first, second] = detectAll(text);
  if (!first) return undefined;
  if (/[\u4e00-\u9fff]/u.test(text)) {
    if (first.lang === "ja" && first.accuracy >= 0.8) return "ja";
    if (first.lang !== "zh" || first.accuracy < 0.8) return undefined;
    return toSimplified(text) === text ? "zh-CN" : "zh-TW";
  }
  if (
    (text.match(/\p{L}/gu)?.length ?? 0) < 10 ||
    first.accuracy < 0.05 ||
    first.accuracy < (second?.accuracy ?? 0) * 1.5
  )
    return undefined;
  return ["en", "es", "fr", "de", "pt"].includes(first.lang)
    ? first.lang
    : undefined;
}
export function sameTranslationLanguage(a: string, b: string): boolean {
  return a === b; // 简繁中文可相互转换。
}
/** 清理模型额外生成的标记，保留原文本来包含的字面内容。 */
export function stripUnexpectedTranslationTokens(source: string, translated: string): string {
  const literal = new Set(source.match(/__KEEP_\d+__/g) ?? []);
  const cleaned = translated.replace(/__KEEP_\d+__/g, token => literal.has(token) ? token : "");
  return cleaned === translated ? translated : cleaned.trim();
}
export function protectTranslationTokens(
  text: string,
  emotes: string[] = [],
  terms: Record<string, string> = {},
) {
  const values: string[] = [];
  const escaped = [...new Set([...emotes, ...Object.keys(terms)])]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((value) => {
      const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return !emotes.includes(value) && /^[a-zA-Z]/.test(value)
        ? `(?<![a-zA-Z0-9_])${escaped}(?![a-zA-Z0-9_])`
        : escaped;
    });
  const pattern = new RegExp(
    [
      "__KEEP_\\d+__",
      ...escaped,
      "https?:\\/\\/[^\\s]+",
      "@[^\\s@]+",
      "\\p{Extended_Pictographic}(?:[\\uFE0F\\u200D]\\p{Extended_Pictographic}?)*",
    ].join("|"),
    "gu",
  );
  const protectedText = text.replace(pattern, (value) => {
    values.push(emotes.includes(value) ? value : (terms[value] ?? value));
    return `__KEEP_${values.length - 1}__`;
  });
  return {
    text: protectedText,
    restore(value: string) {
      for (let index = 0; index < values.length; index++) {
        const token = `__KEEP_${index}__`;
        if (!value.includes(token)) throw new Error("tokens");
      }
      return value.replace(/__KEEP_(\d+)__/g, (_token, index) => values[Number(index)] ?? "");
    },
  };
}
