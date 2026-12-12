import { validTranslationResult } from "./resultValidation.ts";
import {
  eventTermTranslations,
  eventLocalizedTerm,
} from "./eventTerminology.ts";
import otherLocales from "./eventLocales.json" with { type: "json" };
import { MsgType, type DanmakuEvent } from "../protocol/types.ts";
import {
  translationDisplay,
  automaticTranslationEnabled,
  translationEventGroup,
  translationKey,
  translationConfigKey,
  translationEventKey,
  type TranslationSettings,
  type TranslationResult,
  type TranslationOutput,
  type TranslationInput,
  type TranslationContext,
} from "./model.ts";

const labels: Record<string, [string, string, string]> = {
  收起: ["Collapse", "閉じる", "收起"],
  已收到: ["Received", "受信済み", "已收到"],
  人名单: ["winners", "人の当選者", "人名單"],
  待开始: ["Scheduled", "開始待ち", "待開始"],
  送出: ["Sent", "贈った", "送出"],
  开出: ["Opened", "開封", "開出"],
  免费: ["Free", "無料", "免費"],
  开通: ["Joined", "加入", "開通"],
  续费: ["Renewed", "更新", "續費"],
  升级为: ["Upgraded to", "昇格", "升級為"],
  降级为: ["Changed to", "変更", "降級為"],
  升级: ["Upgraded", "昇格", "升級"],
  降级: ["Changed", "変更", "降級"],
  上舰: ["Joined membership", "大航海に加入", "上艦"],
  舰长: eventTermTranslations("舰长"),
  提督: eventTermTranslations("提督"),
  总督: eventTermTranslations("总督"),
  主播: eventTermTranslations("主播"),
  房管: eventTermTranslations("房管"),
  月: ["mo", "か月", "月"],
  天: ["days", "日", "天"],
  年: ["yr", "年", "年"],
  小时: ["h", "時間", "小時"],
  分钟: ["min", "分", "分鐘"],
  秒: ["s", "秒", "秒"],
  陪伴: ["Together", "応援", "陪伴"],
  天选福袋: eventTermTranslations("天选福袋"),
  天选开奖: eventTermTranslations("天选开奖"),
  红包开奖: eventTermTranslations("红包开奖"),
  红包: eventTermTranslations("红包"),
  大航海红包: ["Membership redpocket", "大航海紅包", "大航海紅包"],
  电池红包: ["Battery redpocket", "電池紅包", "電池紅包"],
  发出: ["Started", "開始", "發出"],
  发出红包: ["Sent a redpocket", "紅包を送信", "發出紅包"],
  发出大航海红包: [
    "Sent a membership redpocket",
    "大航海紅包を送信",
    "發出大航海紅包",
  ],
  发出电池红包: ["Sent a battery redpocket", "電池紅包を送信", "發出電池紅包"],
  奖励: ["Prizes", "賞品", "獎勵"],
  口令: ["Keyword", "合言葉", "口令"],
  需送出: ["Required gift", "必要ギフト", "需送出"],
  条件: ["Entry requirements", "参加条件", "條件"],
  获得: ["won", "当選：", "獲得"],
  人: ["people", "人", "人"],
  名单: ["Winners", "当選者", "名單"],
  已撤回: ["Withdrawn", "撤回済み", "已撤回"],
  撤回了一条弹幕: ["Withdrew a message", "コメントを撤回", "撤回了一條彈幕"],
  恭喜主播: ["Congratulations to ", "おめでとう、", "恭喜實況主"],
  舰队规模突破: ["Fleet size reached ", "艦隊規模が到達：", "艦隊規模突破"],
  舰队达成新成就: [
    "New fleet achievement",
    "艦隊の新たな実績",
    "艦隊達成新成就",
  ],
  进入直播间: ["entered the room", "入室した", "進入直播間"],
  关注了主播: ["followed the streamer", "フォローした", "關注了實況主"],
  分享了直播间: ["shared the stream", "配信をシェアした", "分享了直播間"],
  特别关注了主播: [
    "added the streamer to favorites",
    "配信者をお気に入りに追加",
    "特別關注了實況主",
  ],
  与主播互相关注了: [
    "followed each other",
    "相互フォローした",
    "與實況主互相關注了",
  ],
  为主播点赞了: ["liked the stream", "いいねした", "為實況主點讚了"],
  直播开始: ["Stream started", "配信開始", "直播開始"],
  直播结束: ["Stream ended", "配信終了", "直播結束"],
  直播间被警告: eventTermTranslations("直播间被警告"),
  直播间被切断: eventTermTranslations("直播间被切断"),
  直播间被封禁: ["Room suspended", "配信ルーム利用停止", "直播間被封禁"],
  成为房管: ["was appointed mod", "モデレーターに任命", "成為房管"],
  房管名单更新: ["Mod list updated", "モデレーター一覧を更新", "房管名單更新"],
  被禁言: ["was muted", "発言禁止になった", "被禁言"],
  已解除房间禁言: ["Room mute lifted", "発言制限を解除", "已解除房間禁言"],
  已开启房间禁言: ["Room mute enabled", "発言制限を開始", "已開啟房間禁言"],
  已被设为房管: ["was appointed mod", "モデレーターに任命", "已被設為房管"],
  的房管身份已被撤销: [
    "is no longer a mod",
    "モデレーターを解除",
    "的房管身份已被撤銷",
  ],
  直播间分区更新: ["Category changed", "カテゴリ変更", "直播間分區更新"],
  直播间信息已更新: [
    "Room information updated",
    "配信情報を更新",
    "直播間資訊已更新",
  ],
  系统提醒: eventTermTranslations("系统提醒"),
  "房管名单已更新，共 {count} 人": [
    "Mod list updated: {count} people",
    "モデレーター一覧を更新：{count} 人",
    "房管名單已更新，共 {count} 人",
  ],
  "用户等级低于 {level} 级的用户": [
    "User level below {level}",
    "ユーザーレベル {level} 未満",
    "使用者等級低於 {level} 級的使用者",
  ],
  "粉丝勋章等级低于 {level} 级的用户": [
    "Fan badge level below {level}",
    "ファンバッジレベル {level} 未満",
    "粉絲勳章等級低於 {level} 級的使用者",
  ],
  截至: ["Until", "期限", "截至"],
  "解禁时间：": ["Suspension ends: ", "解除日時：", "解禁時間："],
  解禁时间未提供: [
    "End time unavailable",
    "解除日時は未提供",
    "解禁時間未提供",
  ],
  "直播间标题更新：": ["Title updated: ", "タイトル更新：", "直播間標題更新："],
  "分区：": ["Category: ", "カテゴリ：", "分區："],
  "范围：": ["Applies to: ", "対象：", "範圍："],
  全体用户: ["Everyone", "全員", "全體使用者"],
  "（北京时间）": [" (UTC+8)", " (UTC+8)", "（北京時間）"],
  长期有效: ["Indefinite", "無期限", "長期有效"],
  会员限制: ["Members only", "メンバー限定", "會員限制"],
  等待开奖: ["Awaiting results", "抽選待ち", "等待開獎"],
  已开奖: ["Results announced", "抽選済み", "已開獎"],
  已结束: ["Ended", "終了", "已結束"],
  进行中: ["In progress", "実施中", "進行中"],
};
export const EVENT_LABELS = Object.keys(labels);
export function translateEventLabel(source: string, target: string): string {
  if (target === "zh-CN") return source;
  const term = eventLocalizedTerm(source.trim(), target);
  if (term) return term;
  const duration = source.match(/^(\d+)(年|月|天|小时|分钟|秒)$/);
  if (duration) {
    const unit = (
      {
        年: "year",
        月: "month",
        天: "day",
        小时: "hour",
        分钟: "minute",
        秒: "second",
      } as const
    )[duration[2] as "年" | "月" | "天" | "小时" | "分钟" | "秒"];
    return new Intl.NumberFormat(target, {
      style: "unit",
      unit,
      unitDisplay: "short",
      useGrouping: false,
    }).format(Number(duration[1]));
  }
  if (["永久", "永久有效", "长期"].includes(source))
    return translateEventLabel("长期有效", target);

  const index =
    target === "en" ? 0 : target === "ja" ? 1 : target === "zh-TW" ? 2 : -1;
  if (index < 0) {
    const languageIndex = ["ko", "es", "fr", "de", "ru", "pt"].indexOf(target);
    if (languageIndex < 0) return source;
    return (
      (otherLocales as Record<string, string[]>)[source.trim()]?.[
        languageIndex
      ] ?? source
    );
  }
  return labels[source.trim()]?.[index as 0 | 1 | 2] ?? source;
}
export function termEvent(text: string, namespace = "label"): DanmakuEvent {
  return {
    id: `term:${namespace}:${text}`,
    roomId: 0,
    ts: 0,
    msgType: MsgType.Danmu,
    text,
    emotes: Object.fromEntries(
      (text.match(/\{\w+\}/g) ?? []).map((token) => [
        token,
        { url: "", width: 1, height: 1 },
      ]),
    ),
  };
}
export interface EventTranslationField {
  path: string;
  text: string;
  shared?: boolean;
}
export function eventTranslationFields(
  event: DanmakuEvent,
): EventTranslationField[] {
  const fields: EventTranslationField[] = [];
  const add = (path: string, text: string | undefined, shared = false) => {
    if (text?.trim()) fields.push({ path, text, shared });
  };
  if (event.msgType === MsgType.Gift) {
    add("gift.name", event.gift?.name, true);
    add("gift.blindGiftName", event.gift?.blindGiftName, true);
  }
  if (
    [
      MsgType.AnchorLotStart,
      MsgType.AnchorLotAward,
      MsgType.RedPocketStart,
      MsgType.RedPocketWinner,
    ].includes(event.msgType)
  ) {
    add("lottery.awardName", event.lottery?.awardName, true);
    add("lottery.giftName", event.lottery?.giftName, true);
    add("lottery.requireText", event.lottery?.requireText);
    event.lottery?.awards?.forEach((award, index) =>
      add(`lottery.awards.${index}.name`, award.name, true),
    );
    event.lottery?.winners?.forEach((winner, index) =>
      add(`lottery.winners.${index}.awardName`, winner.awardName, true),
    );
  }
  if (event.msgType === MsgType.GuardHonor) {
    for (const name of ["firstLine", "secondLine"] as const) {
      const value = event.honor?.[name];
      if (
        value &&
        !/^(恭喜主播(?:<%.*%>)?|舰队规模突破<%\d+%>|舰队达成新成就)$/.test(
          value,
        )
      )
        add(`honor.${name}`, value);
    }
  }
  if (
    [MsgType.Warning, MsgType.CutOff, MsgType.RoomLock].includes(event.msgType)
  ) {
    const text = event.text?.replace(/^\s*\[系统\]\s*[:：]\s*/, "").trim();
    if (
      text &&
      !labels[text] &&
      !["直播间被超管警告", "直播间被超管切断"].includes(text)
    )
      add("text", text);
  }
  if (event.msgType === MsgType.RoomSilent) {
    const explicit = event.text
      ?.replace(/^\s*\[系统\]\s*[:：]\s*/, "")
      .match(/^(.+开启了禁言)\r?\n范围[：:]\s*(.+)$/);
    if (explicit) {
      add("$system.title", explicit[1]);
      if (translateEventLabel(explicit[2], "en") === explicit[2])
        add("$system.scope", explicit[2]);
    }
  }
  if (
    event.msgType === MsgType.AdminChange &&
    event.text &&
    !labels[event.text] &&
    !/房管名单/.test(event.text)
  )
    add("$system.title", event.text);
  if (event.msgType === MsgType.RoomChange) {
    if (
      !event.stats?.roomTitle &&
      !event.stats?.roomArea &&
      !event.stats?.roomParentArea &&
      event.text &&
      !labels[event.text]
    )
      add("text", event.text);
    add("stats.roomTitle", event.stats?.roomTitle);
    add("stats.roomArea", event.stats?.roomArea, true);
    add("stats.roomParentArea", event.stats?.roomParentArea, true);
  }
  return fields;
}
export function fieldEvent(
  event: DanmakuEvent,
  field: EventTranslationField,
): TranslationInput {
  const contexts: Record<string, TranslationContext> = {
    "gift.name": "gift-name",
    "gift.blindGiftName": "blind-box-name",
    "lottery.giftName": "gift-name",
    "lottery.requireText": "participation",
    "honor.firstLine": "achievement",
    "honor.secondLine": "achievement",
    "stats.roomTitle": "room-title",
    "stats.roomArea": "category",
    "stats.roomParentArea": "category",
    "$system.title": "system-title",
    "$system.scope": "system-scope",
  };
  const context =
    contexts[field.path] ??
    (field.path.startsWith("lottery.")
      ? "prize-name"
      : event.msgType === MsgType.RoomChange
        ? "system-title"
        : "system-reason");
  if (field.shared)
    return {
      ...termEvent(field.text, `name:${context}`),
      translationContext: context,
      translationGroup: translationEventGroup(event),
    };
  const tokens = [
    event.user?.uname,
    event.broadcaster?.uname,
    event.replyTo?.uname,
    ...(field.text.match(/<%[^%]*%>/g) ?? []),
  ].filter((value): value is string => Boolean(value));
  return {
    ...event,
    translationContext: context,
    translationGroup: translationEventGroup(event),
    msgType: MsgType.Danmu,
    text: field.text,
    emoticon: undefined,
    emotes: Object.fromEntries(
      tokens.map((value) => [value, { url: "", width: 1, height: 1 }]),
    ),
  };
}
export function eventTranslationMarkerKey(
  event: DanmakuEvent,
  target: string,
  settings: TranslationSettings,
): string {
  return JSON.stringify([
    "event-fields",
    translationEventKey(event),
    target,
    translationConfigKey(settings),
  ]);
}
interface State {
  settings: TranslationSettings;
  results: Record<string, TranslationResult>;
}
export function eventTranslationKeys(event: DanmakuEvent, settings: TranslationSettings) {
  const target = settings.target;
  if (event.msgType === MsgType.Danmu || event.msgType === MsgType.SuperChat)
    return [translationKey(event, target, settings)];
  const keys = [eventTranslationMarkerKey(event, target, settings)];
  for (const field of eventTranslationFields(event)) {
    keys.push(translationKey(fieldEvent(event, field), target, settings));
    // 手动刷新只替换本条事件的名称，不覆盖同名礼物的共享译文。
    if (field.shared)
      keys.push(translationKey(fieldEvent(event, { ...field, shared: false }), target, settings));
  }
  return keys;
}
export function fieldTranslation(
  event: DanmakuEvent,
  field: EventTranslationField,
  state: State,
  target: string,
) {
  return validTranslationResult(
    state.results[
      translationKey(
        fieldEvent(event, { ...field, shared: false }),
        target,
        state.settings,
      )
    ] ??
    state.results[
      translationKey(fieldEvent(event, field), target, state.settings)
    ]
  );
}
export function eventCopy(
  source: string,
  state: State,
  output: TranslationOutput,
  event?: DanmakuEvent,
): string {
  const display = translationDisplay(state.settings, output);
  if (display.mode === "original") return source;
  const cached =
    validTranslationResult(state.results[
      translationKey(termEvent(source), display.language, state.settings)
    ]) ??
    (event
      ? fieldTranslation(
          event,
          eventTranslationFields(event).find(
            (field) => field.path.startsWith("$") && field.text === source,
          ) ?? { path: "", text: source },
          state,
          display.language,
        )
      : undefined);
  if (
    !(event
      ? automaticTranslationEnabled(state.settings, event)
      : state.settings.enabled) &&
    (!event ||
      (!state.results[
        eventTranslationMarkerKey(event, display.language, state.settings)
      ] &&
        !state.results[
          translationKey(event, display.language, state.settings)
        ])) &&
    !cached
  )
    return source;
  const local = translateEventLabel(source, display.language);
  const translated = local !== source ? local : cached?.text;
  return !translated || translated === source
    ? source
    : display.mode === "translated"
      ? translated
      : `${source} / ${translated}`;
}
export function projectEventFields(
  event: DanmakuEvent,
  state: State,
  output: TranslationOutput,
): DanmakuEvent {
  const display = translationDisplay(state.settings, output);
  if (
    display.mode === "original" ||
    (!automaticTranslationEnabled(state.settings, event) &&
      !state.results[
        eventTranslationMarkerKey(event, display.language, state.settings)
      ])
  )
    return event;
  let result = event;
  for (const field of eventTranslationFields(event)) {
    if (field.path.startsWith("$")) continue;
    const translated = fieldTranslation(
      event,
      field,
      state,
      display.language,
    )?.text;
    if (!translated || translated === field.text) continue;
    const value =
      display.mode === "translated"
        ? translated
        : `${field.text} / ${translated}`;
    if (result === event) result = { ...event };
    let parent: any = result;
    let original: any = event;
    const parts = field.path.split(".");
    for (const name of parts.slice(0, -1)) {
      const next = original[name];
      if (parent[name] === next)
        parent[name] = Array.isArray(next) ? [...next] : { ...next };
      parent = parent[name];
      original = next;
    }
    parent[parts[parts.length - 1]] = value;
  }
  return result;
}
