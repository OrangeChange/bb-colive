import { resolveTemplate, templateKeyForEvent } from "./localizedTemplates.ts";
import { eventLocalizedTerm } from "../translation/eventTerminology.ts";
import type { VoiceEvent, VoiceLanguage } from "./voiceTypes.ts";
import { formatSystemReminderText } from "../components/systemReminder.ts";
import { MsgType, type DanmakuEvent } from "../protocol/types.ts";
import {
  DEFAULT_VOICE_TEMPLATES,
  normalizeLegacyVoiceTemplate,
  type TemplateSegment,
  type VoiceTemplate,
  type VoiceTemplateField,
  type VoiceSettings,
} from "./voiceTypes.ts";
import { formatChineseSpeechNumber } from "./chineseNumber.ts";
import {
  applyVoicePronunciation,
  stripEmojiForSpeech,
  usernamePinyin,
} from "./voicePronunciation.ts";
import {
  resolveUserDisplayName,
  type UserNicknames,
} from "../userNicknames.ts";

const GUARD_NAMES: Record<number, string> = {
  1: "舰长",
  2: "提督",
  3: "总督",
};

function formatAmount(value: number | undefined): string | undefined {
  if (value == null || !Number.isFinite(value)) return undefined;
  return `${value}元`;
}

function getGiftTotalRmb(event: DanmakuEvent): number | undefined {
  const gift = event.gift;
  if (!gift) return undefined;
  const count =
    typeof gift.count === "number" && Number.isFinite(gift.count)
      ? gift.count
      : 1;
  if (gift.blindGiftName) {
    if (gift.blindHitPriceRmb != null) return gift.blindHitPriceRmb * count;
    return undefined;
  }
  if (gift.totalRmb != null) return gift.totalRmb;
  if (gift.priceRmb != null) return gift.priceRmb * count;
  return undefined;
}

function getCompanionDays(event: DanmakuEvent): string | undefined {
  const match = event.text?.match(/陪伴主播(?:的第)?\s*(\d+)\s*天/u);
  return match?.[1] == null
    ? undefined
    : `${formatChineseSpeechNumber(match[1])}天`;
}

function getGuardDuration(event: DanmakuEvent): string | undefined {
  const guard = event.guard;
  if (!guard || !Number.isFinite(guard.count) || guard.count <= 0)
    return undefined;
  const isDayBased = guard.unit?.includes("天") === true;
  if (!isDayBased && guard.count <= 1) return undefined;
  return `${formatChineseSpeechNumber(guard.count)}${isDayBased ? "天" : "个月"}`;
}

function normalizeGiftName(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const normalized = value.replace(/\s*×(?:\s*\d+)?\s*$/u, "").trim();
  return normalized || undefined;
}

function isGiftQuantitySeparator(
  template: VoiceTemplate,
  index: number,
): boolean {
  const segment = template[index];
  const previous = template[index - 1];
  const next = template[index + 1];
  return (
    segment?.kind === "text" &&
    segment.value.trim() === "×" &&
    previous?.kind === "field" &&
    previous.field === "giftName" &&
    next?.kind === "field" &&
    next.field === "quantity"
  );
}

function getFieldValue(
  field: VoiceTemplateField,
  event: DanmakuEvent,
  nicknames: UserNicknames = {},
  speakUsername = true,
): string | undefined {
  switch (field) {
    case "username":
      if (!speakUsername) return undefined;
      return (
        resolveUserDisplayName(event.user, nicknames) ||
        event.lottery?.winners?.[0]?.uname
      );
    case "content":
      if (event.msgType === MsgType.RoomLock)
        return formatSystemReminderText(event);
      if (event.msgType === MsgType.GuardHonor && !event.text)
        return [event.honor?.firstLine, event.honor?.secondLine]
          .filter(Boolean)
          .join(" ")
          .replace(/<%([^%]*)%>/g, "$1");
      return (
        event.text ||
        event.sc?.message ||
        event.lottery?.danmu ||
        event.pocket?.danmu
      );
    case "giftName":
      return normalizeGiftName(
        event.msgType === MsgType.AnchorLotStart ||
          event.msgType === MsgType.AnchorLotAward
          ? event.lottery?.awardName
          : event.gift?.name || event.lottery?.giftName,
      );
    case "blindGiftName":
      return normalizeGiftName(event.gift?.blindGiftName);
    case "quantity":
      if (event.gift?.count != null)
        return event.gift.count > 1
          ? `${formatChineseSpeechNumber(event.gift.count)}个`
          : undefined;
      if (event.guard?.count != null)
        return formatChineseSpeechNumber(event.guard.count);
      if (event.lottery?.awardNum != null)
        return formatChineseSpeechNumber(event.lottery.awardNum);
      return undefined;
    case "amount":
      if (event.msgType === MsgType.RedPocketStart)
        return formatAmount(
          event.lottery?.totalPrice == null
            ? undefined
            : event.lottery.totalPrice / 1000,
        );
      if (event.msgType === MsgType.Gift)
        return formatAmount(getGiftTotalRmb(event));
      return formatAmount(event.sc?.price ?? event.guard?.priceRmb);
    case "guardName":
      return event.guard?.level == null
        ? undefined
        : GUARD_NAMES[event.guard.level];
    case "months":
    case "duration":
      return getGuardDuration(event);
    case "companionDays":
      return getCompanionDays(event);
    case "emoteName":
      if (event.emoticon && event.text && event.text !== "1") return event.text;
      return event.emoticon ? "大表情" : undefined;
  }
}

export function getDefaultVoiceTemplate(
  category: keyof typeof DEFAULT_VOICE_TEMPLATES,
): VoiceTemplate {
  return DEFAULT_VOICE_TEMPLATES[category].map((segment) => ({
    ...segment,
  })) as TemplateSegment[];
}

type VoiceTemplateSettings = Pick<
  VoiceSettings,
  | "templates"
  | "interactTemplates"
  | "redPocketResultTemplate"
  | "anchorLotteryResultTemplate"
  | "pronunciationRules"
> & {
  userNicknames?: UserNicknames;
  speakUsername?: boolean;
  usernameReading?: VoiceSettings["usernameReading"];
  localizedTemplates?: VoiceSettings["localizedTemplates"];
};

export function renderVoiceEventTemplate(
  event: VoiceEvent,
  settings: VoiceTemplateSettings,
): { text: string; omittedFields: VoiceTemplateField[] } {
  const language = event.voiceLanguage ?? "zh-CN";
  const version = resolveTemplate(
    settings,
    language,
    templateKeyForEvent(event),
  );
  if (version.status !== "ready") throw Error("templateUnavailable");
  return renderVoiceTemplate(
    version.segments,
    event,
    settings.pronunciationRules,
    settings.userNicknames,
    settings.speakUsername,
    language,
    settings.usernameReading,
  );
}

export function renderVoiceTemplate(
  template: VoiceTemplate,
  event: VoiceEvent,
  pronunciationRules: VoiceSettings["pronunciationRules"] = [],
  userNicknames: UserNicknames = {},
  speakUsername = true,
  language: VoiceLanguage = "zh-CN",
  usernameReading: VoiceSettings["usernameReading"] = "original",
): { text: string; omittedFields: VoiceTemplateField[] } {
  const omittedFields: VoiceTemplateField[] = [];
  const parts: string[] = [];
  const normalizedTemplate =
    language === "zh-CN" ? normalizeLegacyVoiceTemplate(template) : template;
  const missingFields = new Set<VoiceTemplateField>();
  for(const segment of normalizedTemplate) {
    if(segment.kind === "field" && !localizedField(segment.field,event,language,userNicknames,speakUsername)) missingFields.add(segment.field);
  }
  for (let index = 0; index < normalizedTemplate.length; index += 1) {
    const segment = normalizedTemplate[index];
    if (isGiftQuantitySeparator(normalizedTemplate, index)) continue;
    if (segment.kind === "text") {
      const text = speechTemplateText(normalizedTemplate, index, missingFields);
      parts.push(
        event.msgType === MsgType.Interact
          ? applyVoicePronunciation(text, pronunciationRules)
          : text,
      );
      continue;
    }
    const value = localizedField(
      segment.field,
      event,
      language,
      userNicknames,
      speakUsername,
    );
    if (value) {
      const shouldCorrect =
        segment.field === "username" || segment.field === "content";
      const corrected = shouldCorrect
        ? applyVoicePronunciation(value, pronunciationRules)
        : value;
      parts.push(
        segment.field === "username" && usernameReading === "pinyin"
          ? usernamePinyin(corrected)
          : corrected,
      );
    } else if (!omittedFields.includes(segment.field))
      omittedFields.push(segment.field);
  }
  const text = parts.join("").trim();
  const speechText =
    event.msgType === MsgType.Gift || event.msgType === MsgType.GuardBuy
      ? text.replace(/×/gu, "")
      : text;
  return { text: stripEmojiForSpeech(speechText).trim(), omittedFields };
}

/** 只省略空字段相邻的已知连接词，其他自定义文字保持原样。 */
function speechTemplateText(
  template: VoiceTemplate,
  index: number,
  missing: Set<VoiceTemplateField>,
): string {
  const segment = template[index];
  if (segment.kind !== "text") return "";
  let text = segment.value;
  const before = template[index - 1];
  const after = template[index + 1];
  const follows = (field: VoiceTemplateField) =>
    before?.kind === "field" && before.field === field && missing.has(field);
  const precedes = (field: VoiceTemplateField) =>
    after?.kind === "field" && after.field === field && missing.has(field);
  if (precedes("companionDays"))
    text = text.replace(
      /，已陪伴(?:主播)?$|, supporting the streamer for $|,\s*$|。応援(?:期間は)?$|\. 응원(?: 기간은)?\s*$/u,
      "",
    );
  if (follows("companionDays")) text = text.replace(/^\s*together\b/u, "");
  if (precedes("amount"))
    text = text.replace(/，价值$|，價值$|, worth $| worth $|。金額は$/u, "");
  if (follows("amount")) text = text.replace(/^ 상당의 /u, " ");
  if (precedes("username")) text = text.replace(/Thanks to $/u, "Thanks ");
  if (follows("username")) {
    text = text.replace(/^说[：:]\s*|^說[：:]\s*|^ says:\s*/u, "");
    text = text
      .replace(/^さんと配信者が/u, "配信者と")
      .replace(/^さん(?:[、：:]|が|から|の)/u, "");
    text = text
      .replace(/^님과 스트리머가/u, "스트리머와")
      .replace(/^님(?:이 보낸 |이 |의 |, |: )/u, "");
    text = text.replace(
      /^ and the streamer follow each other/u,
      "Mutual follow with the streamer",
    );
    text = text
      .replace(/^ for /u, "for ")
      .replace(/^ sent a /u, "A ")
      .replace(/^ sent /u, "Sent ");
  }
  return text;
}

function localizedField(
  field: VoiceTemplateField,
  event: VoiceEvent,
  language: VoiceLanguage,
  nicknames: UserNicknames,
  speakUsername: boolean,
): string | undefined {
  if (field === "content" && event.voiceContent !== undefined)
    return event.voiceContent;
  const value = getFieldValue(field, event, nicknames, speakUsername);
  if (language === "zh-CN") return value;
  if (field === "guardName")
    return value ? (eventLocalizedTerm(value, language) ?? value) : undefined;
  if (field === "emoteName" && value === "大表情")
    return {
      "zh-TW": "大表情",
      en: "large emote",
      ja: "大きな絵文字",
      ko: "큰 이모티콘",
    }[language];
  if (field === "amount")
    return value?.replace(/元$/, language === "zh-TW" ? "元" : " CNY");
  const number = (n: number | string) =>
    language === "zh-TW"
      ? formatChineseSpeechNumber(n)
          .replace(/两/g, "兩")
          .replace(/万/g, "萬")
          .replace(/亿/g, "億")
      : String(n);
  const unit = (n: number | string, kind: "day" | "month") => {
    if (language === "zh-TW")
      return `${number(n)}${kind === "day" ? "天" : "個月"}`;
    if (language === "ja") return `${n}${kind === "day" ? "日" : "か月"}`;
    if (language === "ko") return `${n}${kind === "day" ? "일" : "개월"}`;
    return `${n} ${kind}${Number(n) === 1 ? "" : "s"} `;
  };
  if (field === "quantity") {
    if (event.gift?.count != null)
      return event.gift.count > 1
        ? `${number(event.gift.count)}${language === "zh-TW" ? "個" : language === "ja" ? "個の" : language === "ko" ? "개의 " : " "}`
        : undefined;
    const count = event.guard?.count ?? event.lottery?.awardNum;
    return count == null ? undefined : number(count);
  }
  if (field === "duration" || field === "months") {
    const guard = event.guard;
    if (
      !guard ||
      guard.count <= 0 ||
      (!guard.unit?.includes("天") && guard.count <= 1)
    )
      return undefined;
    const duration = unit(guard.count, guard.unit?.includes("天") ? "day" : "month");
    return language === "ko" ? `${duration} ` : duration;
  }
  if (field === "companionDays") {
    const days = event.text?.match(/陪伴主播(?:的第)?\s*(\d+)\s*天/u)?.[1];
    return days ? unit(days, "day") : undefined;
  }
  return value;
}
