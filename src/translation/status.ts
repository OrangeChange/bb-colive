import { TRANSLATION_EVENT_GROUPS, type TranslationSettings } from "./model.ts";

export function translationNeedsSetup(settings: TranslationSettings): boolean {
  const o = settings.options ?? {};
  switch (settings.provider) {
    case "openai":
      return !settings.endpoint.trim() || !settings.model.trim();
    case "gemini":
    case "claude":
      return !settings.model.trim();
    case "libretranslate":
      return !settings.endpoint.trim();
    case "http":
      return (
        !settings.endpoint.trim() ||
        !o.requestTemplate?.trim() ||
        !o.responsePath?.trim()
      );
    case "google":
      return (
        o.edition === "advanced" && (!o.project?.trim() || !o.region?.trim())
      );
    case "baidu":
    case "youdao":
      return !o.appId?.trim();
    default:
      return false;
  }
}
export function translationRunState(
  settings: TranslationSettings,
  pending: number,
  error: string,
  limitedUntil = 0,
  now = Date.now(),
) {
  if (
    translationNeedsSetup(settings) ||
    ["configure", "credentials", "terminology", "sourceUnknown"].includes(
      error,
    ) ||
    error.startsWith("languagePair|")
  )
    return "setup";
  if (limitedUntil > now) return "limited";
  if (pending > 0) return "working";
  if (
    !settings.enabled ||
    TRANSLATION_EVENT_GROUPS.every(
      (group) => settings.autoEvents?.[group] === false,
    )
  )
    return "manual";
  if (error && error !== "quota") return "attention";
  return "ready";
}
