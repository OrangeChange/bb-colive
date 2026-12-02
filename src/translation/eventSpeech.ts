import { MsgType, type DanmakuEvent } from "../protocol/types.ts";
import { getSystemMessage } from "../components/systemReminder.ts";
import { eventCopy, projectEventFields } from "./eventFields.ts";
import type { TranslationSettings, TranslationResult } from "./model.ts";
export function eventSpeech(
  event: DanmakuEvent,
  state: {
    settings: TranslationSettings;
    results: Record<string, TranslationResult>;
  },
  target: string,
): string {
  const view = {
    ...state,
    settings: {
      ...state.settings,
      enabled: true,
      target,
      outputs: { main: { language: target, mode: "translated" as const } },
    },
  };
  const e = projectEventFields(event, view, "main"),
    copy = (text: string) => eventCopy(text, view, "main", event);
  switch (e.msgType) {
    case MsgType.Gift:
      return [
        copy("送出"),
        e.gift?.name,
        `×${e.gift?.count ?? 1}`,
        e.gift?.totalRmb === undefined ? "" : `¥${e.gift.totalRmb}`,
        e.gift?.blindGiftName,
        e.gift?.blindGiftName ? copy("开出") : "",
      ]
        .filter(Boolean)
        .join(" ");
    case MsgType.GuardBuy:
      return [
        copy(e.guard?.action ?? "开通"),
        copy(
          e.guard?.level === 3
            ? "总督"
            : e.guard?.level === 2
              ? "提督"
              : "舰长",
        ),
        e.guard?.count ?? 1,
        copy(e.guard?.unit ?? "月"),
        e.guard?.priceRmb === undefined ? "" : `¥${e.guard.priceRmb}`,
      ].join(" ");
    case MsgType.Interact:
      return copy(e.text ?? "");
    case MsgType.GuardHonor:
      return [e.honor?.firstLine, e.honor?.secondLine]
        .map((line) =>
          (line ?? "")
            .split(/(<%[^%]*%>)/g)
            .map((part) =>
              part.startsWith("<%") ? part.slice(2, -2) : copy(part),
            )
            .join(""),
        )
        .join(" ");
    case MsgType.AnchorLotStart:
      return [
        copy("天选福袋"),
        e.lottery?.awardName,
        e.lottery?.awardNum ? `×${e.lottery.awardNum}` : "",
        e.lottery?.requireText,
      ]
        .filter(Boolean)
        .join(" ");
    case MsgType.RedPocketStart:
      return [
        copy("发出红包"),
        e.lottery?.totalPrice === undefined
          ? ""
          : `¥${e.lottery.totalPrice / 1000}`,
        e.lottery?.awards
          ?.map((award) => `${award.name} ×${award.count}`)
          .join(", "),
      ]
        .filter(Boolean)
        .join(" ");
    case MsgType.AnchorLotAward:
    case MsgType.RedPocketWinner:
      return [
        copy(e.msgType === MsgType.AnchorLotAward ? "天选开奖" : "红包开奖"),
        e.lottery?.winners?.map((winner) => winner.uname).join(", "),
        e.lottery?.awardName,
      ]
        .filter(Boolean)
        .join(" ");
    default: {
      const message = getSystemMessage(e, copy);
      return [message.user ? e.user?.uname : undefined, message.title, message.detail, message.expiry]
        .filter(Boolean)
        .join(" ");
    }
  }
}
