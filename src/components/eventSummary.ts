import { formatUiCurrency, formatUiNumber } from "../i18n/format.ts";
import { uiText } from "../i18n/index.ts";
import { MsgType, type DanmakuEvent, type GiftInfo } from "../protocol/types.ts";

export interface GiftSummary {
  totalRmb: number;
  blindProfitRmb: number;
  blindCount: number;
}

function finite(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value);
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 汇总当前可见的礼物、SC 和大航海；红包、天选不计入。 */
export function summarizeGiftEventsRaw(events: DanmakuEvent[], visibleIndices: number[]): GiftSummary {
  let totalRmb = 0;
  let blindProfitRmb = 0;
  let blindCount = 0;
  for (const index of visibleIndices) {
    const event = events[index];
    if (event?.msgType === MsgType.SuperChat) {
      if (finite(event.sc?.price)) totalRmb += event.sc.price;
      continue;
    }
    if (event?.msgType === MsgType.GuardBuy) {
      if (finite(event.guard?.priceRmb)) totalRmb += event.guard.priceRmb;
      continue;
    }
    if (event?.msgType !== MsgType.Gift || !event.gift) continue;
    const gift: GiftInfo = event.gift;
    const count = gift.count || 1;
    if (gift.blindGiftName) {
      blindCount += 1;
      const hitUnit = gift.blindHitPriceRmb ?? gift.priceRmb;
      const costUnit = gift.blindPriceRmb;
      if (finite(hitUnit)) totalRmb += hitUnit * count;
      if (finite(hitUnit) && finite(costUnit)) blindProfitRmb += (hitUnit - costUnit) * count;
      continue;
    }
    if (finite(gift.totalRmb)) totalRmb += gift.totalRmb;
    else if (finite(gift.priceRmb)) totalRmb += gift.priceRmb * count;
  }
  return { totalRmb, blindProfitRmb, blindCount };
}

function money(value: number): string {
  return formatUiCurrency(value);
}

export function formatGiftSummary(value: GiftSummary): string {
  const summary = { ...value, totalRmb: roundMoney(value.totalRmb), blindProfitRmb: roundMoney(value.blindProfitRmb) };
  const blind = summary.blindCount > 0
    ? uiText("liveSummary.blindProfit", { sign: summary.blindProfitRmb > 0 ? "▲+" : summary.blindProfitRmb < 0 ? "▼-" : "", amount: formatUiNumber(Math.abs(summary.blindProfitRmb), { minimumFractionDigits: summary.blindProfitRmb % 1 ? 2 : 0, maximumFractionDigits: 2 }) })
    : "";
  return uiText("liveSummary.total", { amount: money(summary.totalRmb), blind });
}

export function summarizeGiftEvents(events: DanmakuEvent[], visibleIndices: number[]): GiftSummary {
  const summary = summarizeGiftEventsRaw(events, visibleIndices);
  return { ...summary, totalRmb: roundMoney(summary.totalRmb), blindProfitRmb: roundMoney(summary.blindProfitRmb) };
}
