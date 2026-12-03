import { formatDebugContentTemplate } from "../debugContent";
import type { DebugGiftOption, DebugRunRecord } from "../debugModel";
import { debugVisibleRecordData } from "./panelModel";
import { Section, t } from "./controls";
function Value({ value, field }: { value: unknown; field?: string }) {
  if (value === undefined || value === null) return <>—</>;
  if (typeof value === "boolean") return <>{t(value ? "yes" : "no")}</>;
  if (field === "rpType") return <>{t("pocketTypes." + value)}</>;
  if (field === "sourcePolicy") return <>{t("sourcePolicies." + value)}</>;
  if (field === "participantFilter")
    return <>{t("participantFilters." + value)}</>;
  if (field === "scDurationMode") return <>{t("durationModes." + value)}</>;
  if (field === "rankKind") return <>{t("rankKinds." + value)}</>;
  if (field === "lockExpiry" || field === "awardDistribution")
    return <>{t("options." + value)}</>;
  if (
    typeof value === "string" &&
    ![
      "contentMode",
      "giftNature",
      "comboMode",
      "translationMode",
      "deleteMode",
      "guardAction",
      "guardMode",
      "guardUnit",
      "guardPriceMode",
      "honorTemplate",
      "honorSource",
      "requirement",
      "winnerSource",
      "winnerCountMode",
      "blockPeriod",
      "silentType",
      "auditType",
      "statsMode",
    ].includes(field ?? "")
  )
    return <>{value}</>;
  if (typeof value === "string") {
    const actions: Record<string, string> = {
      开通: "guardOpen",
      续费: "guardRenew",
      升级: "guardUpgrade",
      降级: "guardDowngrade",
    };
    return <>{t("options." + (actions[value] ?? value))}</>;
  }
  if (typeof value === "number") return <>{value}</>;
  if (Array.isArray(value))
    return (
      <div>
        {value.map((x, i) => (
          <div className="debug-record-value" key={i}>
            {typeof x === "object" && x !== null ? (
              <Value value={x} />
            ) : (
              String(x)
            )}
          </div>
        ))}
      </div>
    );
  return (
    <dl className="debug-snapshot">
      {Object.entries(value).map(([key, v]) => (
        <div key={key}>
          <dt>{t("fields." + key)}</dt>
          <dd>
            <Value value={v} field={key} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function RecordDetails({ record }: { record: DebugRunRecord }) {
  return (
    <>
      <Section title={t("effectiveConfig")}>
        <dl className="debug-snapshot">
          <div>
            <dt>{t("eventConfig")}</dt>
            <dd>{record.eventName}</dd>
          </div>
          <div>
            <dt>{t("type")}</dt>
            <dd>{t("events." + record.type)}</dd>
          </div>
          <div>
            <dt>{t("round")}</dt>
            <dd>{record.round}</dd>
          </div>
          {record.user && (
            <>
              <div>
                <dt>{t("user")}</dt>
                <dd>
                  {record.user.uname} · UID {record.user.uid}
                </dd>
              </div>
              <div>
                <dt>{t("guard")}</dt>
                <dd>{t("guardLevels." + record.user.guardLevel)}</dd>
              </div>
            </>
          )}
        </dl>
        <Value value={debugVisibleRecordData(record.data, record.type)} />
        {record.data.contentMode === "compose" && <Section title={t("contentTemplate")}><p className="debug-record-template">{formatDebugContentTemplate(record.data)}</p></Section>}
        {["sets", "compose"].includes(record.data.contentMode ?? "") &&
          ["chat", "reply", "sc"].includes(record.type) && (
            <Section title={t("fields.contentSets")}>
              {record.data.contentSets?.map((set) => (
                <div className="debug-subsection" key={set.id}>
                  <h3>{set.name}</h3>
                  <p className="debug-hint">
                    {record.data.contentMode === "sets" && <>{t("weight")} {set.weight} · </>}{t("order")}{" "}
                    {t("options." + set.order)}
                  </p>
                  <ol className="debug-record-messages">
                    {set.messages.map((message, i) => (
                      <li key={i}>{message}</li>
                    ))}
                  </ol>
                </div>
              ))}
            </Section>
          )}
        {!!record.data.gifts?.length && (
          <RecordGifts
            title={t("giftOptions")}
            gifts={record.data.gifts}
            mode={
              record.data.giftNature === "blind"
                ? "blind"
                : record.data.giftNature === "free"
                  ? "free"
                  : "gifts"
            }
          />
        )}
        {(record.data.giftRequired ?? record.data.requirement === "gift") &&
          record.data.requiredGift && (
            <RecordGifts
              title={t("requiredGift")}
              gifts={[record.data.requiredGift]}
              mode="requirement"
            />
          )}
        {!!record.data.awards?.length && (
          <RecordGifts
            title={t("awards")}
            gifts={record.data.awards}
            mode="awards"
          />
        )}
        {record.data.media?.map((m) => (
          <div className="debug-inline" key={m.id}>
            <img className="debug-media" src={m.url} alt={m.name} />
            <span>
              {m.name} · {m.width} × {m.height}
            </span>
          </div>
        ))}
      </Section>
      <Section
        title={t(record.updates?.length ? "stateResults" : "deliveredEvents")}
      >
        {record.updates?.length ? (
          <p>
            {record.type === "guardProfile"
              ? t("resultGuardProfile", {
                  count: record.data.roomGuardCount ?? 0,
                })
              : record.type === "rankSnapshot"
                ? t("resultRankSnapshot", {
                    count: Math.max(
                      0,
                      ...record.updates.flatMap((x) =>
                        x.kind === "insights"
                          ? [
                              x.contribution?.users.length ?? 0,
                              x.guard?.users.length ?? 0,
                            ]
                          : [],
                      ),
                    ),
                  })
                : t("events.lotteryEnd")}
          </p>
        ) : null}
        {record.events.map((e) => (
          <div className="debug-delivered-event" key={e.id}>
            <strong>{e.user?.uname}</strong>
            <p>
              {e.text}
              {e.gift && (
                <>
                  {" "}
                  · {e.gift.name} × {e.gift.count} · {e.gift.priceRmb ?? 0} CNY
                </>
              )}
              {e.sc && <> · {e.sc.price} CNY</>}
              {e.guard && (
                <>
                  {" "}
                  · {t("guardLevels." + e.guard.level)} · {e.guard.priceRmb} CNY
                </>
              )}
            </p>
          </div>
        ))}
      </Section>
      <details className="debug-details">
        <summary>{t("advancedData")}</summary>
        <pre className="debug-record-json">
          {JSON.stringify(
            {
              data: record.data,
              events: record.events,
              updates: record.updates,
            },
            null,
            2,
          )}
        </pre>
      </details>
    </>
  );
}
function RecordGifts({
  title,
  gifts,
  mode = "gifts",
}: {
  title: string;
  gifts: DebugGiftOption[];
  mode?: "gifts" | "free" | "blind" | "requirement" | "awards";
}) {
  return (
    <Section title={title}>
      {gifts.map((g) => (
        <p key={g.id}>
          {g.name}
          {(mode === "gifts" || mode === "free") && (
            <>
              {" "}
              · {g.min}–{g.max}
            </>
          )}
          {mode === "awards" && (
            <>
              {" "}
              · {t("fields.awardCount")} {g.min}
            </>
          )}
          {mode === "free" && (
            <>
              {" "}
              · {t("options.free")} · {t("weight")} {g.weight}
            </>
          )}
          {(mode === "gifts" || mode === "blind") && (
            <>
              {" "}
              · {g.price} CNY · {t("weight")} {g.weight}
            </>
          )}
        </p>
      ))}
    </Section>
  );
}
