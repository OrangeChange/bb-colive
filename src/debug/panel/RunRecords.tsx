import { useMemo, useState } from "react";
import { Button } from "../../components/shadcn/button";
import { Input } from "../../components/shadcn/input";
import { UiSelect } from "../../components/ui/Select";
import { formatUiCurrency } from "../../i18n/format";
import type { DebugRunRecord } from "../debugModel";
import { debugRecordContent, filterDebugRecords } from "./recordSummary";
import { t } from "./controls";
import "./RunRecords.css";

export function RunRecords({
  records,
  onDetails,
}: {
  records: DebugRunRecord[];
  onDetails: (record: DebugRunRecord) => void;
}) {
  const [query, setQuery] = useState(""),
    [type, setType] = useState("all");
  const visible = useMemo(
    () => filterDebugRecords(records, query, type),
    [records, query, type],
  );
  const sourceNames = useMemo(
    () =>
      new Map(
        records.flatMap((record) =>
          record.events.map((event) => [event.id, record.eventName] as const),
        ),
      ),
    [records],
  );
  return (
    <section className="debug-run-records">
      <search className="debug-record-filters">
        <Input
          type="search"
          aria-label={t("recordSearch")}
          placeholder={t("recordSearch")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <UiSelect
          ariaLabel={t("type")}
          value={type}
          options={[
            { value: "all", label: t("allTypes") },
            ...[...new Set(records.map((record) => record.type))].map(
              (value) => ({ value, label: t("events." + value) }),
            ),
          ]}
          onValueChange={setType}
        />
      </search>
      {visible.length ? (
        <div className="debug-table-wrap">
          <table className="debug-table">
            <thead>
              <tr>
                <th>{t("round")}</th>
                <th>{t("eventConfig")}</th>
                <th>{t("recordContent")}</th>
                <th>{t("user")}</th>
                <th>{t("delivered")}</th>
                <th>{t("details")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((record) => {
                const content = debugRecordContent(record),
                  sources = [
                    ...new Set(
                      record.sourceIds
                        .map((id) => sourceNames.get(id))
                        .filter((name): name is string => !!name),
                    ),
                  ];
                return (
                  <tr key={record.id}>
                    <td>{record.round}</td>
                    <td className="debug-name-cell">
                      <strong>{record.eventName}</strong>
                      <div className="debug-hint">
                        {t("events." + record.type)}
                      </div>
                    </td>
                    <td className="debug-record-content">
                      {content.gifts.length ? (
                        content.gifts.map((gift) => (
                          <div key={gift.name}>
                            {t("recordGiftContent", {
                              name: gift.name,
                              count: gift.count,
                              amount: formatUiCurrency(gift.amount),
                            })}
                          </div>
                        ))
                      ) : content.amount !== undefined ? (
                        <span>
                          {content.text} · {formatUiCurrency(content.amount)}
                        </span>
                      ) : (
                        <span>
                          {content.text ||
                            t("recordGenerated", {
                              count: record.events.length,
                            })}
                        </span>
                      )}
                      {sources.length > 0 && (
                        <div className="debug-hint">
                          {t("recordSources", { names: sources.join(" / ") })}
                        </div>
                      )}
                    </td>
                    <td>{record.user?.uname ?? "—"}</td>
                    <td>
                      {record.updates?.length
                        ? t("stateUpdated")
                        : record.events.length}
                    </td>
                    <td>
                      <Button variant="ghost" onClick={() => onDetails(record)}>
                        {t("details")}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="debug-empty">
          {t(records.length ? "recordNoMatches" : "emptyRecords")}
        </p>
      )}
    </section>
  );
}
