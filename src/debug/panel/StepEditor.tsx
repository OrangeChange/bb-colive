import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import {
  newDebugId,
  getDebugStepEndMode,
  type DebugSendingStep,
  type DebugSendingPreset,
  type DebugStepEvent,
  type DebugTestConfig,
} from "../debugModel";
import { Input } from "../../components/shadcn/input";
import { SelectionTools, SelectAll, SortHandle } from "./ListActions";
import { reorderVisible } from "./interactionModel";
import { debugNeedsViewer } from "../debugRunValidation";
import { debugSourceTypes } from "../debugCatalog";
import { debugGiftQuantities } from "./panelModel";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../../components/shadcn/dialog";
import { ScrollArea } from "../../components/shadcn/scroll-area";
import { Choice, Num, Pick, Section, Toggle, t } from "./controls";
export function StepEditor({
  step,
  config,
  preset,
  onChange,
  onEditEvent,
}: {
  step: DebugSendingStep;
  config: DebugTestConfig;
  preset: DebugSendingPreset;
  onChange: (s: DebugSendingStep) => void;
  onEditEvent: (id: string) => void;
}) {
  const [adding, setAdding] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const choices = config.events.filter(
    (e) =>
      e.enabled &&
      (!query ||
        e.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()) ||
        t("events." + e.type).includes(query)),
  );
  const selection = selected.filter((id) =>
    step.events.some((e) => e.id === id),
  );
  const endMode = getDebugStepEndMode(step);
  const put = (p: Partial<DebugSendingStep>) => onChange({ ...step, ...p }),
    item = (id: string, p: Partial<DebugStepEvent>) =>
      put({
        events: step.events.map((x) => (x.id === id ? { ...x, ...p } : x)),
      });
  const before = preset.steps.slice(
    0,
    preset.steps.findIndex((s) => s.id === step.id),
  );
  const sourceOptions = (
    sourceId: string | undefined,
    types?: readonly string[],
  ) => [
    ...(sourceId && !before.some((s) => s.id === sourceId)
      ? [{ value: sourceId, label: t("invalidSource") }]
      : []),
    ...before
      .filter(
        (s) =>
          s.kind === "send" &&
          s.events.some((x) => {
            const event = config.events.find((e) => e.id === x.eventId);
            return (
              event &&
              (types
                ? types.includes(event.type)
                : debugNeedsViewer(event.type))
            );
          }),
      )
      .map((s) => ({ value: s.id, label: s.name })),
  ];
  const groups = [
    { value: "all", label: t("allViewers") },
    { value: "guards", label: t("guardViewers") },
    ...config.groups.map((g) => ({ value: g.id, label: g.name })),
  ];
  return (
    <>
      {step.kind === "wait" ? (
        <Section title={t("wait")}>
          <Num
            label={t("waitSeconds")}
            value={step.waitSeconds}
            step={0.1}
            onChange={(waitSeconds) => put({ waitSeconds })}
          />
        </Section>
      ) : (
        <>
          <Section
            title={t("sendingContent")}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setAdding([]);
                  setQuery("");
                  setSelecting(true);
                }}
              >
                <Plus />
                {t("addEvents")}
              </Button>
            }
          >
            <Dialog open={selecting} onOpenChange={setSelecting}>
              <DialogContent className="debug-name-dialog debug-overlay">
                <DialogHeader>
                  <DialogTitle>{t("addEvents")}</DialogTitle>
                </DialogHeader>
                <Input
                  type="search"
                  aria-label={t("searchConfig")}
                  placeholder={t("searchConfig")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <SelectionTools
                  selected={adding}
                  visible={choices.map((e) => e.id)}
                  onChange={setAdding}
                />
                <ScrollArea className="debug-event-picker">
                  <div className="debug-picker-options">
                    {choices.map((e) => (
                      <Toggle
                        key={e.id}
                        label={
                          e.name +
                          " · " +
                          t("events." + e.type) +
                          (step.events.some((row) => row.eventId === e.id)
                            ? " · " + t("alreadyAdded")
                            : "")
                        }
                        value={adding.includes(e.id)}
                        onChange={(v) =>
                          setAdding((ids) =>
                            v
                              ? [...ids, e.id]
                              : ids.filter((id) => id !== e.id),
                          )
                        }
                      />
                    ))}
                    {!choices.length && (
                      <p className="debug-hint">
                        {t(query ? "noConfigMatches" : "emptyEvents")}
                      </p>
                    )}
                  </div>
                </ScrollArea>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setSelecting(false)}>
                    {t("cancel")}
                  </Button>
                  <Button
                    disabled={!adding.length}
                    onClick={() => {
                      put({
                        events: [
                          ...step.events,
                          ...adding.map((eventId) => ({
                            id: newDebugId(),
                            eventId,
                            count: 1,
                            weight: 100,
                          })),
                        ],
                      });
                      setSelecting(false);
                    }}
                  >
                    {t("addSelected", { count: adding.length })}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <SelectionTools
              selected={selection}
              visible={step.events.map((e) => e.id)}
              onChange={setSelected}
            />
            {!!selection.length && (
              <div className="debug-bulk-actions">
                <Button
                  variant="outline"
                  onClick={() => {
                    put({
                      events: step.events.filter(
                        (e) => !selection.includes(e.id),
                      ),
                    });
                    setSelected([]);
                  }}
                >
                  {t("removeSelected")}
                </Button>
              </div>
            )}
            <div className="debug-table-wrap">
              <table className="debug-table debug-send-table">
                <thead>
                  <tr>
                    <th className="debug-sort-cell" />
                    <th className="debug-select-cell">
                      <SelectAll
                        selected={selection}
                        visible={step.events.map((e) => e.id)}
                        onChange={setSelected}
                      />
                    </th>
                    <th>{t("eventConfig")}</th>
                    <th>
                      {t(
                        endMode === "duration" && step.mode !== "ordered"
                          ? "weight"
                          : "count",
                      )}
                    </th>
                    <th>{t("manage")}</th>
                  </tr>
                </thead>
                <tbody data-sort-list>
                  {step.events.map((x) => {
                    const requirement = preset.requirements.find(
                      (reference) => reference.eventId === x.eventId,
                    );
                    const candidate = config.events.find(
                      (event) => event.id === x.eventId,
                    );
                    const e =
                      candidate &&
                      (!requirement || candidate.type === requirement.type)
                        ? candidate
                        : undefined;
                    return (
                      <tr key={x.id} data-sort-id={x.id}>
                        <td className="debug-sort-cell">
                          <SortHandle
                            id={x.id}
                            name={e?.name ?? t("missingEvent")}
                            onMove={(source, target) =>
                              put({
                                events: reorderVisible(
                                  step.events,
                                  step.events.map((e) => e.id),
                                  source,
                                  target,
                                ),
                              })
                            }
                          />
                        </td>
                        <td className="debug-select-cell">
                          <Toggle
                            label={t("selectNamed", {
                              name: e?.name ?? t("missingEvent"),
                            })}
                            value={selected.includes(x.id)}
                            onChange={(value) =>
                              setSelected((ids) =>
                                value
                                  ? [...ids, x.id]
                                  : ids.filter((id) => id !== x.id),
                              )
                            }
                          />
                        </td>
                        <td className="debug-name-cell">
                          {e ? (
                            <Button
                              variant="link"
                              className="debug-name-link"
                              title={e.name}
                              onClick={() => onEditEvent(e.id)}
                            >
                              {e.name}
                            </Button>
                          ) : (
                            t("missingEvent")
                          )}
                          {!e && (
                            <Pick
                              label={t("replacement")}
                              value=""
                              options={config.events
                                .filter(
                                  (event) =>
                                    !requirement ||
                                    event.type === requirement.type,
                                )
                                .map((event) => ({
                                  value: event.id,
                                  label: event.name,
                                }))}
                              onChange={(eventId) =>
                                item(x.id, {
                                  eventId,
                                  ...(!requirement
                                    ? {
                                        sourceStepId: undefined,
                                        participantStepId: undefined,
                                      }
                                    : {}),
                                })
                              }
                            />
                          )}
                          {e && (
                            <p className="debug-hint">
                              {t("eventAudience", {
                                name:
                                  groups.find(
                                    (g) => g.value === e.viewerGroupId,
                                  )?.label ?? t("missingAudience"),
                              })}
                            </p>
                          )}
                          {e &&
                            ["gift", "blindGift", "freeGift"].includes(
                              e.type,
                            ) &&
                            (() => {
                              const q = debugGiftQuantities(
                                { ...e, data: { ...e.data, ...x.overrides } },
                                x.count,
                              );
                              return (
                                <p className="debug-hint">
                                  {t("giftSummary", {
                                    min: q.min,
                                    max: q.max,
                                    combo: q.combo,
                                  })}
                                  {q.boxes > 0
                                    ? " · " +
                                      t("boxSummary", { count: q.boxes })
                                    : ""}
                                </p>
                              );
                            })()}
                        </td>
                        <td className="debug-event-quantity">
                          <Num
                            hideLabel
                            label={e?.name ?? t("count")}
                            value={
                              endMode === "duration" && step.mode !== "ordered"
                                ? x.weight
                                : x.count
                            }
                            onChange={(v) =>
                              item(x.id, {
                                [endMode === "duration" &&
                                step.mode !== "ordered"
                                  ? "weight"
                                  : "count"]: v,
                              })
                            }
                          />
                        </td>
                        <td>
                          <div className="debug-inline">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t("remove")}
                              onClick={() =>
                                put({
                                  events: step.events.filter(
                                    (v) => v.id !== x.id,
                                  ),
                                })
                              }
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
          <Section title={t("sendMode")}>
            <Choice
              label={t("endCondition")}
              value={endMode}
              values={["count", "duration"]}
              onChange={(endMode) =>
                put({
                  endMode,
                  mode: step.mode === "continuous" ? "mixed" : step.mode,
                })
              }
            />
            {endMode === "duration" && (
              <Num
                label={t("minutes")}
                value={step.minutes}
                step={0.1}
                onChange={(minutes) => put({ minutes })}
              />
            )}
            <Choice
              label={t("arrangement")}
              value={step.mode === "ordered" ? "ordered" : "mixed"}
              values={["mixed", "ordered"]}
              onChange={(mode) => put({ mode, endMode })}
            />
            <Choice
              label={t("gapMode")}
              value={step.gapMode}
              values={["fixed", "random"]}
              onChange={(gapMode) => put({ gapMode })}
            />
            <div className="debug-inline">
              {step.gapMode === "fixed" ? (
                <Num
                  label={t("intervalMs")}
                  value={step.interval}
                  onChange={(interval) => put({ interval })}
                />
              ) : (
                <>
                  <Num
                    label={t("randomMin")}
                    value={step.randomMin}
                    onChange={(randomMin) => put({ randomMin })}
                  />
                  <Num
                    label={t("randomMax")}
                    value={step.randomMax}
                    onChange={(randomMax) => put({ randomMax })}
                  />
                </>
              )}
            </div>
          </Section>
          <Section title={t("viewers")}>
            <Toggle
              label={t("overrideViewers")}
              value={step.overrideViewers}
              onChange={(overrideViewers) => put({ overrideViewers })}
            />
            {step.overrideViewers && (
              <>
                <Pick
                  label={t("viewerSource")}
                  value={step.viewerSourceStepId ?? "pool"}
                  options={[
                    { value: "pool", label: t("allGeneratedViewers") },
                    ...sourceOptions(step.viewerSourceStepId),
                  ]}
                  onChange={(v) =>
                    put({ viewerSourceStepId: v === "pool" ? undefined : v })
                  }
                />
                <Pick
                  label={t("sourceFilter")}
                  value={step.viewerGroupId}
                  options={groups}
                  onChange={(viewerGroupId) => put({ viewerGroupId })}
                />
                <Num
                  label={t("participants")}
                  value={step.viewerCount}
                  min={1}
                  onChange={(viewerCount) => put({ viewerCount })}
                />
              </>
            )}
          </Section>
          <Section title={t("batch")}>
            <Toggle
              label={t("batch")}
              value={step.partition}
              onChange={(partition) => put({ partition })}
            />
            {step.partition && (
              <>
                <div className="debug-inline">
                  <Num
                    label={t("batchSize")}
                    value={step.batchSize}
                    min={1}
                    onChange={(batchSize) => put({ batchSize })}
                  />
                  <Num
                    label={t("batchGap")}
                    value={step.batchGap}
                    step={0.1}
                    onChange={(batchGap) => put({ batchGap })}
                  />
                </div>
                <Toggle
                  label={t("uniquePerBatch")}
                  value={step.uniquePerBatch}
                  onChange={(uniquePerBatch) => put({ uniquePerBatch })}
                />
              </>
            )}
          </Section>
          {step.events.map((x) => {
            const e = config.events.find((e) => e.id === x.eventId);
            if (!e) return null;
            const sources = debugSourceTypes(e.type);
            if (
              !sources.length &&
              !["lotteryAward", "pocketAward"].includes(e.type)
            )
              return null;
            return (
              <Section key={x.id} title={e.name}>
                {!sourceOptions(undefined, sources).length &&
                  e.type !== "honor" && (
                    <p className="debug-error">{t("addPreviousSource")}</p>
                  )}
                {sources.length > 0 && (
                  <Pick
                    label={t(
                      e.type === "scDelete"
                        ? "withdrawSource"
                        : ["lotteryAward", "pocketAward"].includes(e.type)
                          ? "activitySource"
                          : "sourceStep",
                    )}
                    value={x.sourceStepId ?? "none"}
                    options={[
                      {
                        value: "none",
                        label: t(
                          e.type === "honor" ? "existingGuard" : "noSource",
                        ),
                      },
                      ...sourceOptions(x.sourceStepId, sources),
                    ]}
                    onChange={(sourceStepId) =>
                      item(x.id, {
                        sourceStepId:
                          sourceStepId === "none" ? undefined : sourceStepId,
                      })
                    }
                  />
                )}{" "}
                {["lotteryAward", "pocketAward"].includes(e.type) &&
                  ({ ...e.data, ...x.overrides }.winnerSource ??
                    "participants") === "participants" && (
                    <Pick
                      label={t("participantStep")}
                      value={x.participantStepId ?? ""}
                      options={sourceOptions(x.participantStepId)}
                      onChange={(participantStepId) =>
                        item(x.id, { participantStepId })
                      }
                    />
                  )}
              </Section>
            );
          })}
        </>
      )}
    </>
  );
}
