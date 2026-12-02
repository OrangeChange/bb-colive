import { MsgType } from "../protocol/types.ts";
import {
  DEFAULT_VOICE_TEMPLATES,
  DEFAULT_INTERACT_VOICE_TEMPLATES,
  DEFAULT_RED_POCKET_RESULT_TEMPLATE,
  DEFAULT_ANCHOR_LOTTERY_RESULT_TEMPLATE,
  VOICE_TEMPLATE_FIELDS,
  type VoiceEvent,
  type VoiceLanguage,
  type VoiceSettings,
  type VoiceTemplate,
  type VoiceTemplateKey,
  type VoiceTemplateField,
  type LocalizedVoiceTemplates,
} from "./voiceTypes.ts";

type TemplateSettings = Pick<
  VoiceSettings,
  | "templates"
  | "interactTemplates"
  | "redPocketResultTemplate"
  | "anchorLotteryResultTemplate"
> & { localizedTemplates?: LocalizedVoiceTemplates };
const copy = (template: VoiceTemplate): VoiceTemplate =>
  template.map((segment) => ({ ...segment }));
const equal = (a: VoiceTemplate, b: VoiceTemplate) =>
  JSON.stringify(a) === JSON.stringify(b);

export function parseTemplate(text: string): VoiceTemplate {
  return text
    .split(/(\{\w+\})/u)
    .filter(Boolean)
    .map((value) =>
      value.startsWith("{")
        ? { kind: "field", field: value.slice(1, -1) as VoiceTemplateField }
        : { kind: "text", value },
    );
}

/** 每个版本的固定文案独立保存，字段仍使用同一组定义。 */
const defaults: Record<
  Exclude<VoiceLanguage, "zh-CN">,
  Record<VoiceTemplateKey, string>
> = {
  "zh-TW": {
    danmu: "{username}說：{content}",
    interact: "{username}{content}",
    gift: "感謝{username}送的{quantity}{giftName}，價值{amount}",
    blindBox:
      "{username}送的{quantity}{blindGiftName}開出了{giftName}，價值{amount}",
    redPocket: "{username}發了{amount}紅包",
    anchorLottery: "天選開始了，獎品是{giftName}",
    superChat: "{username}發了{amount}醒目留言：{content}",
    guard: "感謝{username}開通{duration}{guardName}，已陪伴{companionDays}",
    system: "{content}",
    "interact:entry": "{username}來了",
    "interact:follow": "{username}追蹤了",
    "interact:share": "{username}分享了直播間",
    "interact:specialFollow": "{username}特別關注了",
    "interact:mutualFollow": "{username}互相追蹤了",
    "interact:like": "{username}按讚了",
    "redPocket:result": "紅包開獎了",
    "anchorLottery:result": "天選開獎了",
  },
  en: {
    danmu: "{username} says: {content}",
    interact: "{username} {content}",
    gift: "Thanks {username} for {quantity}{giftName}, worth {amount}",
    blindBox:
      "{username} sent {quantity}{blindGiftName}, opening {giftName} worth {amount}",
    redPocket: "{username} sent a redpocket worth {amount}",
    anchorLottery: "Lottery started, prize: {giftName}",
    superChat: "{username} sent a Super Chat worth {amount}: {content}",
    guard:
      "Thanks {username} for {duration}{guardName} membership, {companionDays} together",
    system: "{content}",
    "interact:entry": "{username} joined",
    "interact:follow": "{username} followed",
    "interact:share": "{username} shared the stream",
    "interact:specialFollow": "{username} added the streamer to Special Follow",
    "interact:mutualFollow": "{username} and the streamer follow each other",
    "interact:like": "{username} liked the stream",
    "redPocket:result": "Redpocket draw is complete",
    "anchorLottery:result": "Lottery draw is complete",
  },
  ja: {
    danmu: "{username}さん：{content}",
    interact: "{username}さんが{content}",
    gift: "{username}さん、{quantity}{giftName}ありがとうございます。金額は{amount}",
    blindBox:
      "{username}さんの{quantity}{blindGiftName}から{giftName}が出ました。金額は{amount}",
    redPocket: "{username}さんが{amount}の紅包を送りました",
    anchorLottery: "抽選が始まりました。賞品は{giftName}です",
    superChat: "{username}さんから{amount}のスーパーチャット：{content}",
    guard:
      "{username}さん、{duration}{guardName}メンバーシップへの加入ありがとうございます。応援{companionDays}",
    system: "{content}",
    "interact:entry": "{username}さんが入室しました",
    "interact:follow": "{username}さんがフォローしました",
    "interact:share": "{username}さんが配信をシェアしました",
    "interact:specialFollow": "{username}さんが特別フォローしました",
    "interact:mutualFollow": "{username}さんと配信者が相互フォローになりました",
    "interact:like": "{username}さんがいいねしました",
    "redPocket:result": "紅包の抽選が終了しました",
    "anchorLottery:result": "抽選が終了しました",
  },
  ko: {
    danmu: "{username}님: {content}",
    interact: "{username}님이 {content}",
    gift: "{username}님, {amount} 상당의 {quantity}{giftName} 선물 감사합니다",
    blindBox:
      "{username}님이 보낸 {quantity}{blindGiftName}에서 {amount} 상당의 {giftName}이 나왔습니다",
    redPocket: "{username}님이 {amount} Redpocket을 보냈습니다",
    anchorLottery: "추첨 복주머니가 시작되었습니다. 경품은 {giftName}입니다",
    superChat: "{username}님의 {amount} 슈퍼챗: {content}",
    guard:
      "{username}님, {duration}{guardName} 멤버십 가입 감사합니다. 응원 {companionDays}",
    system: "{content}",
    "interact:entry": "{username}님이 입장했습니다",
    "interact:follow": "{username}님이 팔로우했습니다",
    "interact:share": "{username}님이 방송을 공유했습니다",
    "interact:specialFollow": "{username}님이 특별 팔로우했습니다",
    "interact:mutualFollow": "{username}님과 스트리머가 서로 팔로우합니다",
    "interact:like": "{username}님이 좋아요를 눌렀습니다",
    "redPocket:result": "Redpocket 추첨이 끝났습니다",
    "anchorLottery:result": "복주머니 추첨이 끝났습니다",
  },
};

export function sourceTemplate(
  settings: TemplateSettings,
  key: VoiceTemplateKey,
): VoiceTemplate {
  if (key.startsWith("interact:"))
    return settings.interactTemplates[
      key.slice(9) as keyof typeof settings.interactTemplates
    ];
  if (key === "redPocket:result") return settings.redPocketResultTemplate;
  if (key === "anchorLottery:result")
    return settings.anchorLotteryResultTemplate;
  return settings.templates[key as keyof typeof settings.templates];
}
export function defaultTemplate(
  language: VoiceLanguage,
  key: VoiceTemplateKey,
): VoiceTemplate {
  if (language !== "zh-CN") return parseTemplate(defaults[language][key]);
  return copy(
    sourceTemplate(
      {
        templates: DEFAULT_VOICE_TEMPLATES,
        interactTemplates: DEFAULT_INTERACT_VOICE_TEMPLATES,
        redPocketResultTemplate: DEFAULT_RED_POCKET_RESULT_TEMPLATE,
        anchorLotteryResultTemplate: DEFAULT_ANCHOR_LOTTERY_RESULT_TEMPLATE,
      },
      key,
    ),
  );
}
export function resolveTemplate(
  settings: TemplateSettings,
  language: VoiceLanguage,
  key: VoiceTemplateKey,
): { segments: VoiceTemplate; status: "ready" | "missing" | "stale" } {
  const source = sourceTemplate(settings, key);
  if (language === "zh-CN") return { segments: source, status: "ready" };
  const saved = settings.localizedTemplates?.[language]?.[key];
  if (saved)
    return {
      segments: saved.segments,
      status: equal(source, saved.source) ? "ready" : "stale",
    };
  return {
    segments: defaultTemplate(language, key),
    status: equal(source, defaultTemplate("zh-CN", key)) ? "ready" : "missing",
  };
}
export function templateKeyForEvent(event: VoiceEvent): VoiceTemplateKey {
  if (event.msgType === MsgType.Interact && event.interactKind)
    return `interact:${event.interactKind}`;
  if (event.msgType === MsgType.Interact) return "interact";
  if (event.msgType === MsgType.RedPocketWinner) return "redPocket:result";
  if (event.msgType === MsgType.AnchorLotAward) return "anchorLottery:result";
  if (event.msgType === MsgType.Gift)
    return event.gift?.blindGiftName ? "blindBox" : "gift";
  if (event.msgType === MsgType.SuperChat) return "superChat";
  if (event.msgType === MsgType.GuardBuy) return "guard";
  if (event.msgType === MsgType.RedPocketStart) return "redPocket";
  if (event.msgType === MsgType.AnchorLotStart) return "anchorLottery";
  return event.msgType === MsgType.Danmu ? "danmu" : "system";
}
export function encodeTemplate(template: VoiceTemplate): {
  text: string;
  tokens: string[];
} {
  const tokens: string[] = [];
  return {
    text: template
      .map((segment) =>
        segment.kind === "text"
          ? segment.value
          : (tokens.push(`__FIELD_${tokens.length}__`),
            tokens[tokens.length - 1]),
      )
      .join(""),
    tokens,
  };
}
export function decodeGeneratedTemplate(
  text: string,
  source: VoiceTemplate,
): VoiceTemplate {
  const fields = source.filter((segment) => segment.kind === "field");
  const matches = [...text.matchAll(/__FIELD_(\d+)__/g)];
  if (
    matches.length !== fields.length ||
    fields.some(
      (_, i) => matches.filter((m) => Number(m[1]) === i).length !== 1,
    )
  )
    throw Error("templateFields");
  return text
    .split(/(__FIELD_\d+__)/g)
    .filter(Boolean)
    .map((value) => {
      const match = value.match(/^__FIELD_(\d+)__$/);
      return match ? { ...fields[Number(match[1])] } : { kind: "text", value };
    });
}
export function normalizeLocalizedTemplates(
  value: unknown,
): LocalizedVoiceTemplates {
  const result: LocalizedVoiceTemplates = {};
  if (!value || typeof value !== "object") return result;
  const valid = (v: unknown): v is VoiceTemplate =>
    Array.isArray(v) &&
    v.every(
      (s) =>
        s &&
        ((s.kind === "text" && typeof s.value === "string") ||
          (s.kind === "field" &&
            [...VOICE_TEMPLATE_FIELDS, "months"].includes(s.field))),
    );
  for (const language of Object.keys(defaults) as Exclude<
    VoiceLanguage,
    "zh-CN"
  >[]) {
    const versions = (value as LocalizedVoiceTemplates)[language];
    if (!versions) continue;
    for (const key of Object.keys(defaults[language]) as VoiceTemplateKey[]) {
      const entry = versions[key];
      if (entry && valid(entry.source) && valid(entry.segments))
        (result[language] ??= {})[key] = {
          source: copy(entry.source),
          segments: copy(entry.segments),
        };
    }
  }
  return result;
}
