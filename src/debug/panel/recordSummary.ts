import type { DebugRunRecord } from "../debugModel.ts";
import { uiText } from "../../i18n/index.ts";

export function debugRecordContent(record: DebugRunRecord) {
  const unique = [
    ...new Map(record.events.map((event) => [event.id, event])).values(),
  ];
  const originals = unique.filter((event) => !event.isComboUpdate);
  const events = originals.length ? originals : unique;
  const gifts = new Map<
    string,
    { name: string; count: number; amount: number }
  >();
  for (const event of events) {
    const gift = event.gift;
    if (!gift) continue;
    const name = gift.blindGiftName
      ? `${gift.blindGiftName} → ${gift.name}`
      : gift.name;
    const current = gifts.get(name) ?? { name, count: 0, amount: 0 };
    current.count += gift.count;
    current.amount += gift.isFree
      ? 0
      : (gift.paymentRmb ??
        (gift.blindPriceRmb !== undefined
          ? gift.blindPriceRmb * gift.count
          : (gift.totalRmb ?? (gift.priceRmb ?? 0) * gift.count)));
    current.amount = Math.round(current.amount * 1000) / 1000;
    gifts.set(name, current);
  }
  const first = events[0];
  const statistic =
    first?.stats?.[
      record.type as
        "watched" | "online" | "rankCount" | "likes" | "fans" | "fansClub"
    ];
  const updateText =
    record.type === "guardProfile"
      ? uiText("debugPanel.resultGuardProfile", {
          count: record.data.roomGuardCount ?? 0,
        })
      : record.type === "rankSnapshot"
        ? uiText("debugPanel.resultRankSnapshot", {
            count: Math.max(
              0,
              ...(record.updates ?? []).flatMap((x) =>
                x.kind === "insights"
                  ? [
                      x.contribution?.users.length ?? 0,
                      x.guard?.users.length ?? 0,
                    ]
                  : [],
              ),
            ),
          })
        : record.type === "lotteryEnd"
          ? uiText("debugPanel.events.lotteryEnd")
          : "";
  const text =
    updateText ||
    (statistic !== undefined ? String(statistic) : "") ||
    (record.type === "pocketStart"
      ? uiText("debugPanel.events.pocketStart")
      : "") ||
    (first?.sc?.message ??
      first?.text ??
      (first?.honor
        ? `${first.honor.firstLine} ${first.honor.secondLine}`.replace(
            /<%|%>/g,
            "",
          )
        : (first?.lottery?.awardName ?? "")));
  const amount =
    first?.sc?.price ??
    first?.guard?.priceRmb ??
    (record.type === "pocketStart" && first?.lottery?.totalPrice !== undefined
      ? first.lottery.totalPrice / 1000
      : undefined);
  return { text, amount, gifts: [...gifts.values()] };
}
export function filterDebugRecords(
  records: DebugRunRecord[],
  query: string,
  type: string,
): DebugRunRecord[] {
  const term = query.trim().toLocaleLowerCase();
  return records.filter((record) => {
    if (type !== "all" && record.type !== type) return false;
    if (!term) return true;
    const content = debugRecordContent(record);
    return [
      record.eventName,
      record.user?.uname ?? "",
      record.type,
      content.text,
      ...content.gifts.map((gift) => gift.name),
    ].some((value) => value.toLocaleLowerCase().includes(term));
  });
}
