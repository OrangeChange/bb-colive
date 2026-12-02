import en from "../i18n/en.json" with { type: "json" };
import ja from "../i18n/ja.json" with { type: "json" };
import traditional from "../i18n/zh-Hant.json" with { type: "json" };
import otherLocales from "./eventLocales.json" with { type: "json" };
import type { TranslationContext } from "./model.ts";

const reviewedKeys = {
  弹幕: "theme.BLIVECHAT_CAPABILITY.eventLabels.danmaku",
  醒目留言: "theme.BLIVECHAT_CAPABILITY.eventLabels.superchat",
  大航海: "theme.BLIVECHAT_CAPABILITY.eventLabels.guard",
  舰长: "theme.BLIVECHAT_CAPABILITY.identityLabels.captain",
  提督: "theme.BLIVECHAT_CAPABILITY.identityLabels.admiral",
  总督: "theme.BLIVECHAT_CAPABILITY.identityLabels.governor",
  房管: "theme.BLIVECHAT_CAPABILITY.identityLabels.moderator",
  主播: "theme.BLIVECHAT_CAPABILITY.identityLabels.anchor",
  盲盒: "laplacePreview.LaplacePreview.blind",
  天选: "laplacePreview.LaplacePreview.lottery",
  天选福袋: "laplacePreview.LaplacePreview.lottery",
  红包: "laplacePreview.LaplacePreview.redEnvelope",
  粉丝牌: "theme.parts.fanMedal.label",
  粉丝勋章: "settings.LAPLACE_SETTING_LABELS.showMedal",
  荣耀勋章: "settings.LAPLACE_SETTING_LABELS.showWealthMedal",
  直播间被警告: "laplacePreview.SIMULATION_TYPES11",
  直播间被切断: "laplacePreview.SIMULATION_TYPES12",
  系统提醒: "systemReminderBell.title",
  天选开奖: "laplacePreview.SIMULATION_TYPES19",
  红包开奖: "laplacePreview.SIMULATION_TYPES17",
} as const;
const reviewedTerms: Record<string, [string, string, string]> = {
  ...Object.fromEntries(
    Object.entries(reviewedKeys).map(([source, key]) => [
      source,
      [en[key], ja[key], traditional[key]],
    ]),
  ),
  成就: ["Achievement", "実績", "成就"],
  瓜子红包: ["Coin redpocket", "コイン紅包", "瓜子紅包"],
  小心心: ["Little Heart", "ハート", "小心心"],
  荣耀等级: ["Wealth level", "栄耀レベル", "榮耀等級"],
};
const koreanTerms: Record<string, string> = {
  弹幕: "채팅",
  醒目留言: "슈퍼챗",
  大航海: "대항해 멤버십",
  盲盒: "랜덤 박스",
  天选: "추첨 복주머니",
  粉丝牌: "팬 메달",
  粉丝勋章: "팬 메달",
  荣耀勋章: "부의 메달",
  荣耀等级: "부의 레벨",
  成就: "업적",
  瓜子红包: "코인 Redpocket",
  小心心: "작은 하트",
  ...Object.fromEntries(
    Object.keys(reviewedTerms)
      .filter((key) => key in otherLocales)
      .map((key) => [key, (otherLocales as Record<string, string[]>)[key][0]]),
  ),
};
export function eventLocalizedTerm(
  source: string,
  target: string,
): string | undefined {
  if (target === "ko") return koreanTerms[source];
  const index =
    target === "en"
      ? 0
      : target === "ja"
        ? 1
        : target === "zh-TW"
          ? 2
          : undefined;
  return index === undefined ? undefined : reviewedTerms[source]?.[index];
}
export function eventTermTranslations(
  source: string,
): [string, string, string] {
  return reviewedTerms[source];
}

const contexts: Record<TranslationContext, string> = {
  "voice-template": "a live-stream TTS template as a whole; keep each protected field exactly once and reorder fields naturally",
  "gift-name":
    "a Bilibili virtual gift name; keep the proper name concise and do not add a sentence",
  "blind-box-name":
    "a Bilibili blind box name; keep the proper name concise and do not add a sentence",
  "prize-name":
    "a lottery or redpocket prize name; do not add an action or an explanation",
  participation:
    "lottery or redpocket participation requirements; preserve eligibility, thresholds and logical conditions",
  achievement:
    "a Bilibili membership achievement announcement; preserve names, milestones and highlight markers",
  "system-reason":
    "a platform moderation notice explaining a warning, stream cutoff or suspension; preserve the stated reason without inventing a rule or consequence",
  "system-scope":
    "a room mute scope or eligibility restriction; preserve who may speak, thresholds and logical conditions",
  "system-title":
    "a concise platform system event heading; preserve the action and its actor",
  "room-title":
    "a user-written stream room title; preserve its intent and proper names without treating ordinary words as platform features",
  category: "a streaming category name; return a short category label",
};
export function eventTranslationContext(context: TranslationContext): string {
  return `Translate ${contexts[context]}.`;
}

/** 平台事件使用审核术语；专名和用户标题仅匹配整个字段。 */
export function eventTerminology(
  text: string,
  target: string,
  context: TranslationContext,
  glossary = "",
): Record<string, string> {
  const language =
    target === "en" ? 0 : target === "ja" ? 1 : target === "zh-TW" ? 2 : -1;
  if (language < 0 && target !== "zh-CN" && target !== "ko") return {};
  const terms: Record<string, string> = {};
  const overrides = Object.fromEntries(
    glossary
      .split("\n")
      .map((line) => line.split(/\s*=\s*|\t/).map((part) => part.trim()))
      .filter((pair) => pair.length === 2 && pair.every(Boolean)),
  );
  const exactOnly = [
    "gift-name",
    "blind-box-name",
    "prize-name",
    "room-title",
    "category",
  ].includes(context);
  for (const source of Object.keys(reviewedTerms)) {
    const translations = eventTermTranslations(source),
      translated =
        target === "zh-CN" ? source : eventLocalizedTerm(source, target);
    if (!translated) continue;
    for (const original of [
      source,
      ...translations,
      ...(koreanTerms[source] ? [koreanTerms[source]] : []),
    ]) {
      if (exactOnly && text.trim() !== original) continue;
      const value = overrides[original] ?? translated;
      if (original !== value && text.includes(original))
        terms[original] = value;
    }
  }
  return terms;
}
