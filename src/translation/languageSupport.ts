import {
  TRANSLATION_LANGUAGES,
  CORE_TRANSLATION_LANGUAGES,
  type TranslationProvider,
  type TranslationSettings,
} from "./model.ts";
import type { TranslationTransport } from "./providers.ts";

export interface LibreLanguage {
  code: string;
  targets: string[];
}
export const languageNames: Record<string, string> = {
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  ru: "Русский",
  pt: "Português",
};
export function canonicalLanguage(code: string): string {
  const value = code.toLowerCase();
  return ["zh", "zh-cn", "zh-hans"].includes(value)
    ? "zh-CN"
    : ["zt", "zh-tw", "zh-hant"].includes(value)
      ? "zh-TW"
      : ["pb", "pt-br", "pt-pt"].includes(value)
        ? "pt"
        : value;
}
export function unsupportedLanguagePair(
  provider: TranslationProvider,
  source: string,
  target: string,
): Error {
  return Error(`languagePair|${provider}|${source}|${target}`);
}
export function isTranslationLanguageError(error: string): boolean {
  return error.startsWith("languagePair|") || error === "sourceUnknown";
}
export function supportsLanguagePair(
  settings: TranslationSettings,
  source: string,
  target: string,
  languages?: LibreLanguage[],
): boolean {
  if (!(CORE_TRANSLATION_LANGUAGES as readonly string[]).includes(target)) return false;
  if (settings.provider === "libretranslate") {
    if (!languages) return false;
    return languages.some(
      (language) =>
        (source === "auto" || canonicalLanguage(language.code) === source) &&
        language.targets.some((code) => canonicalLanguage(code) === target),
    );
  }
  if (settings.provider === "caiyun") {
    const chinese = ["zh-CN", "zh-TW"];
    if (![...chinese, "en", "ja", "ko"].includes(target)) return false;
    if (source === "auto") return true;
    return (
      [...chinese, "en", "ja", "ko"].includes(source) &&
      source !== target &&
      (chinese.includes(source) || chinese.includes(target))
    );
  }
  return true;
}
export function availableTranslationLanguages(
  settings: TranslationSettings,
  kind: "source" | "target",
  languages?: LibreLanguage[],
): string[] {
  if (kind === "source")
    return TRANSLATION_LANGUAGES.filter((source) =>
      settings.provider === "caiyun"
        ? ["zh-CN", "zh-TW", "en", "ja", "ko"].includes(source)
        : settings.provider !== "libretranslate" ||
          languages?.some(
            (language) =>
              canonicalLanguage(language.code) === source &&
              language.targets.length > 0,
          ),
    );
  return CORE_TRANSLATION_LANGUAGES.filter((target) =>
    supportsLanguagePair(settings, settings.source, target, languages),
  );
}
const libreLanguages = new Map<string, Promise<LibreLanguage[]>>();
export async function loadLibreLanguages(
  settings: TranslationSettings,
  transport: TranslationTransport,
  refresh = false,
): Promise<LibreLanguage[]> {
  const base = settings.endpoint.trim().replace(/\/+$/, "");
  if (!base) throw Error("configure");
  if (!refresh && libreLanguages.has(base)) return libreLanguages.get(base)!;
  const request = transport({
    provider: "libretranslate",
    url: base + "/languages",
    method: "GET",
  }).then((value) => {
    if (
      !Array.isArray(value) ||
      !value.length ||
      value.some(
        (language) =>
          typeof language.code !== "string" || !Array.isArray(language.targets),
      )
    )
      throw Error("languagesUnavailable");
    return value as LibreLanguage[];
  });
  libreLanguages.set(base, request);
  try {
    return await request;
  } catch (error) {
    if (libreLanguages.get(base) === request) libreLanguages.delete(base);
    throw error;
  }
}
