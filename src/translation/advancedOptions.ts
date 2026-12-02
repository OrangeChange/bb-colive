import type { TranslationSettings, TranslationOptions } from "./model.ts";
import type { TranslationTransport } from "./providers.ts";

export interface DeepLLanguage {
  lang: string;
  usable_as_source: boolean;
  usable_as_target: boolean;
  features: Record<string, unknown>;
}
export function advancedOptionSupport(
  settings: TranslationSettings,
  languages?: DeepLLanguage[],
) {
  const { source, target, provider } = settings;
  const englishPair =
    source !== "auto" && source !== target && [source, target].includes("en");
  let glossary: boolean | undefined = true;
  let formality: boolean | undefined = true;
  let style: boolean | undefined = true;
  if (provider === "deepl") {
    const sourceCode = source.startsWith("zh") ? "zh" : source;
    const targetCode =
      target === "zh-CN" ? "zh-hans" : target === "zh-TW" ? "zh-hant" : target;
    const targetLanguage =
      languages?.find(
        (l) => l.usable_as_target && l.lang.toLowerCase() === targetCode,
      ) ??
      languages?.find(
        (l) =>
          l.usable_as_target &&
          l.lang.toLowerCase().startsWith(targetCode + "-"),
      );
    const sourceSupports = (feature: string) =>
      languages?.some(
        (l) =>
          l.usable_as_source &&
          (source === "auto" || l.lang.toLowerCase() === sourceCode) &&
          feature in l.features,
      );
    glossary = languages
      ? Boolean(targetLanguage?.features.glossary && sourceSupports("glossary"))
      : undefined;
    formality = languages
      ? Boolean(targetLanguage?.features.formality)
      : undefined;
    style = languages
      ? Boolean(targetLanguage?.features.style_rules)
      : undefined;
  } else if (provider === "microsoft") glossary = englishPair;
  const domain =
    source === "auto"
      ? ["zh-CN", "zh-TW", "en"].includes(target)
      : englishPair && [source, target].some((code) => code.startsWith("zh"));
  return {
    glossary,
    formality,
    style,
    domain,
    suggestedSource: source === "auto",
    fallback:
      provider === "youdao"
        ? domain &&
          Boolean(
            settings.options?.domain && settings.options.domain !== "general",
          )
        : Boolean(settings.options?.category),
    ignoreCase: Boolean(settings.options?.glossaryId?.trim()),
  };
}
export function effectiveAdvancedOptions(
  settings: TranslationSettings,
  languages?: DeepLLanguage[],
): TranslationOptions {
  const options = { ...settings.options };
  const support = advancedOptionSupport(settings, languages);
  if (settings.provider === "deepl") {
    if (support.glossary === false) delete options.glossaryId;
    if (support.formality === false) delete options.formality;
    if (support.style === false) delete options.styleId;
  }
  if (settings.provider === "microsoft") {
    if (!support.glossary) options.useGlossary = false;
    if (!support.suggestedSource) delete options.suggestedSource;
  }
  if (settings.provider === "youdao" && !support.domain) {
    delete options.domain;
    delete options.fallback;
  }
  return options;
}
const deepLLanguages = new Map<string, Promise<DeepLLanguage[]>>();
export async function loadDeepLLanguages(
  settings: TranslationSettings,
  transport: TranslationTransport,
  refresh = false,
): Promise<DeepLLanguage[]> {
  const base =
    settings.endpoint.trim().replace(/\/+$/, "") || "https://api.deepl.com";
  if (!refresh && deepLLanguages.has(base)) return deepLLanguages.get(base)!;
  const request = transport({
    provider: "deepl",
    method: "GET",
    url: base + "/v3/languages?resource=translate_text",
  }).then((value) => {
    if (
      !Array.isArray(value) ||
      !value.length ||
      value.some(
        (l) =>
          typeof l.lang !== "string" ||
          !l.features ||
          typeof l.usable_as_target !== "boolean" ||
          typeof l.usable_as_source !== "boolean",
      )
    )
      throw Error("languagesUnavailable");
    return value as DeepLLanguage[];
  });
  deepLLanguages.set(base, request);
  try {
    return await request;
  } catch (error) {
    if (deepLLanguages.get(base) === request) deepLLanguages.delete(base);
    throw error;
  }
}
