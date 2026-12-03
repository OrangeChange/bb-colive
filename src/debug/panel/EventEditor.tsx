import { ScAmounts } from "./ScAmounts";
import { ContentEditor } from "./ContentEditor";
import { GiftOptions } from "./GiftOptions";
import { useRef, useState, useId, useEffect } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import { GiftCatalogPicker } from "../../components/GiftCatalogPicker";
import {
  debugEventDefaults,
  newDebugId,
  type DebugEventConfig,
  type DebugEventData,
  type DebugTestConfig,
} from "../debugModel";
import {
  debugNumericFields,
  debugTextFields,
  debugSelectFields,
  debugEditorFieldVisible,
} from "../debugCatalog";
import { Choice, Num, Pick, Section, Text, Toggle, t } from "./controls";
import { RuleField } from "./RuleField";
import { debugSourceTypes } from "../debugCatalog";
import { DanmakuEmoticonPicker } from "../../components/DanmakuEmoticonPicker";
import { DanmakuRichInput } from "../../components/DanmakuRichInput";
import { useSession } from "../../stores/session";
import { repairDebugBlindSelection } from "../debugGiftResources";
import { getOfficialBlindPool } from "../../protocol/officialBlind";
import { loadGiftCatalogConfig } from "../../protocol/gifts";
import {
  repairDebugPlatformGifts,
  poolDebugGifts,
} from "../debugGiftResources";
import type { OfficialBlindPool } from "../../protocol/officialBlindPool";
import { EffectPicker } from "./EffectPicker";

function BlindResults({
  data,
  onChange,
  roomId,
}: {
  data: DebugEventData;
  onChange: (patch: Partial<DebugEventData>) => void;
  roomId?: number;
}) {
  const [pool, setPool] = useState<OfficialBlindPool>();
  const [status, setStatus] = useState<"loading" | "failed" | "ready">(
    "loading",
  );
  const [retry, setRetry] = useState(0);
  const latest = useRef({ data, onChange });
  latest.current = { data, onChange };
  useEffect(() => {
    let active = true;
    if (!data.blindId) return;
    setStatus("loading");
    setPool(undefined);
    loadGiftCatalogConfig(roomId ?? 0)
      .then((c) => {
        const corrected = repairDebugBlindSelection(latest.current.data, c);
        if (corrected) {
          if (active) latest.current.onChange(corrected);
          return Promise.reject(new Error("selection-updated"));
        }
        return getOfficialBlindPool(data.blindId!);
      })
      .then(
        (p) => {
          if (!active) return;
          if (!p.gifts.length || p.price === null) {
            setStatus("failed");
            return;
          }
          setPool(p);
          setStatus("ready");
          const current = latest.current;
          if (!current.data.gifts?.length) {
            const gifts = poolDebugGifts(p);
            if (gifts)
              current.onChange({
                gifts,
                blindPrice: p.price,
                blindName: p.name,
              });
          }
        },
        () => {
          if (active) setStatus("failed");
        },
      );
    return () => {
      active = false;
    };
  }, [data.blindId, retry]);
  if (!data.blindId) return <p className="debug-hint">{t("chooseBoxFirst")}</p>;
  if (status !== "ready" || !pool)
    return (
      <div role={status === "failed" ? "alert" : "status"}>
        <p>{t(status === "failed" ? "poolFailed" : "poolLoading")}</p>
        {status === "failed" && (
          <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
            {t("retry")}
          </Button>
        )}
      </div>
    );
  return (
    <>
      <Section title={t("officialPool")}>
        <div className="debug-official-pool">
          {pool.gifts.map((g) => (
            <span key={g.id}>
              {g.image && (
                <img
                  src={g.image}
                  alt=""
                  width={32}
                  height={32}
                  style={{ objectFit: "contain" }}
                />
              )}
              {g.name} · {g.price} {t("currencyYuan")} · {g.chance}
            </span>
          ))}
        </div>
        <Button
          variant="outline"
          disabled={!poolDebugGifts(pool)}
          onClick={() => {
            const gifts = poolDebugGifts(pool);
            if (gifts) onChange({ gifts });
          }}
        >
          {t("useOfficialPool")}
        </Button>
        {!data.gifts?.length && <p role="alert">{t("choosePoolResults")}</p>}
      </Section>
      <GiftOptions
        mode="blind"
        value={data.gifts ?? []}
        title={t("blindResults")}
        onChange={(gifts) => onChange({ gifts })}
        pool={pool}
        roomId={roomId}
      />
    </>
  );
}
function PlatformGifts({
  data,
  onChange,
  roomId,
  free = false,
}: {
  data: DebugEventData;
  onChange: (patch: Partial<DebugEventData>) => void;
  roomId?: number;
  free?: boolean;
}) {
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const latest = useRef({ data, onChange });
  latest.current = { data, onChange };
  const signature = JSON.stringify(data.gifts ?? []);
  useEffect(() => {
    let active = true;
    setError("");
    loadGiftCatalogConfig(roomId ?? 0).then(
      (c) => {
        if (!active) return;
        const current = latest.current;
        const gifts = repairDebugPlatformGifts(
          current.data.gifts ?? [],
          c,
          free ? "free" : "normal",
        );
        if (!gifts) {
          setError(t("giftMismatch"));
          return;
        }
        if (JSON.stringify(gifts) !== JSON.stringify(current.data.gifts ?? []))
          current.onChange({ gifts });
      },
      () => {
        if (active) setError(t("giftCatalogFailed"));
      },
    );
    return () => {
      active = false;
    };
  }, [roomId, free, signature, retry]);
  return error ? (
    <div role="alert">
      <p>{error}</p>
      <Button variant="outline" onClick={() => setRetry((n) => n + 1)}>
        {t("retry")}
      </Button>
    </div>
  ) : null;
}
export function EventEditor({
  event,
  config,
  onChange,
  resourceRoomId,
  currentGuardCount,
}: {
  event: DebugEventConfig;
  config: DebugTestConfig;
  onChange: (v: DebugEventData) => void;
  resourceRoomId?: number;
  resourcesEnabled?: boolean;
  currentGuardCount?: number;
}) {
  const richId = useId();
  const session = useSession((s) => s.session);
  const [showEmotes, setShowEmotes] = useState(true);
  const d = {
      ...debugEventDefaults(event.type),
      ...event.data,
    },
    put = (patch: Partial<DebugEventData>) =>
      onChange({ ...event.data, ...patch });
  const emoteRoom = resourceRoomId ?? 0;
  const effectiveType = ["freeGift", "gift", "blindGift"].includes(event.type)
    ? d.giftNature === "blind"
      ? "blindGift"
      : d.giftNature === "free"
        ? "freeGift"
        : d.giftNature === "normal"
          ? "gift"
          : event.type
    : event.type;
  const groups = [
    { value: "all", label: t("allViewers") },
    ...config.groups.map((g) => ({ value: g.id, label: g.name })),
  ];
  const text = ["chat", "reply", "sc"].includes(event.type),
    gift = ["gift", "blindGift", "freeGift"].includes(event.type),
    media = ["emoticon", "mixedText"].includes(event.type),
    award = ["lotteryAward", "pocketAward"].includes(event.type);
  const numericFields = (debugNumericFields[effectiveType] ?? []).filter(
    (field) =>
      !(
        effectiveType === "guardProfile" &&
        ["roomGuardCount", "achievement"].includes(field)
      ) &&
      !(effectiveType === "sc" && ["scPrice", "duration"].includes(field)) &&
      ![
        "duplicateCount",
        "comboCount",
        "comboInterval",
        ...(effectiveType === "blindGift"
          ? ["blindId", "blindPrice", "boxes"]
          : []),
      ].includes(field) &&
      debugEditorFieldVisible(field, d),
  );
  const textFields = (debugTextFields[effectiveType] ?? []).filter(
    (field) =>
      !(
        ["warning", "cutOff", "lock"].includes(effectiveType) &&
        field === "text"
      ) &&
      !(effectiveType === "roomChange" && d.roomVariants?.length) &&
      !(effectiveType === "blindGift" && field === "blindName") &&
      debugEditorFieldVisible(field, d),
  );
  const selectFields = (debugSelectFields[effectiveType] ?? []).filter(
    (x) => x.field !== "translationMode",
  );
  return (
    <div className="debug-event-editor">
      {text && (
        <ContentEditor
          data={d}
          type={event.type as "chat" | "reply" | "sc"}
          onChange={put}
        />
      )}
      {media && (
        <Section title={t("media")}>
          {event.type === "mixedText" && (
            <>
              {" "}
              <RuleField
                field="mixedText"
                label={t("body")}
                data={{ ...d, mixedText: d.mixedText ?? "" }}
                onChange={put}
                renderFixed={
                  <DanmakuRichInput
                    id={richId}
                    value={d.mixedText ?? ""}
                    emoticons={Object.fromEntries(
                      (d.media ?? []).map((m) => [
                        !m.unique && d.media?.length === 1
                          ? (d.emoteToken ?? m.name)
                          : m.name,
                        {
                          unique: m.unique ?? m.id,
                          text: m.name,
                          url: m.url,
                          width: m.width,
                          height: m.height,
                          available: true,
                          unlockText: "",
                          textual: m.textual ?? true,
                        },
                      ]),
                    )}
                    statusId="debug-mixed-content-status" readOnly={false}
                    invalid={false}
                    label={t("body")}
                    onChange={(mixedText) => put({ mixedText })}
                    onKeyDown={() => {}}
                  />
                }
              />
            </>
          )}{" "}
          <div className="debug-inline">
            <Button
              variant="outline"
              disabled={!emoteRoom}
              onClick={() => setShowEmotes((v) => !v)}
            >
              {t("platformEmotes")}
            </Button>
          </div>
          {showEmotes && emoteRoom > 0 && (
            <DanmakuEmoticonPicker
              allowUnavailable
              kind={event.type === "emoticon" ? "large" : "inline"}
              roomId={emoteRoom}
              cookie={session?.cookie ?? ""}
              accountKey={String(session?.mid ?? "guest")}
              onChoose={(m) => {
                const item = {
                  id: newDebugId(),
                  name:
                    event.type === "mixedText" && !m.text.startsWith("[")
                      ? `[${m.text}]`
                      : m.text,
                  url: m.url,
                  width: m.width,
                  height: m.height,
                  unique: m.unique,
                  textual: m.textual,
                  weight: 100,
                };
                put({
                  media: [
                    ...(d.media ?? []).filter((x) => x.unique !== m.unique),
                    item,
                  ],
                  ...(event.type === "mixedText"
                    ? {
                        mixedText:
                          (d.mixedText ?? "") +
                          (m.text.startsWith("[") ? m.text : `[${m.text}]`),
                      }
                    : {}),
                });
              }}
            />
          )}
          {d.media?.map((m) => (
            <div className="debug-inline" key={m.id}>
              <img className="debug-media" src={m.url} alt={m.name} />
              <span>{m.name}</span>
              <span>
                {m.width} × {m.height}
              </span>
              {event.type === "emoticon" && (
                <Num
                  label={t("weight")}
                  value={m.weight}
                  onChange={(weight) =>
                    put({
                      media: d.media!.map((x) =>
                        x.id === m.id ? { ...x, weight } : x,
                      ),
                    })
                  }
                />
              )}
              <Button
                variant="ghost"
                aria-label={t("removeNamed", { name: m.name })}
                onClick={() =>
                  put({ media: d.media!.filter((x) => x.id !== m.id) })
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </Section>
      )}
      {event.type === "lotteryStart" && (
        <Section title={t("participation")}>
          <Toggle
            label={t("giftRequired")}
            value={d.giftRequired ?? d.requirement === "gift"}
            onChange={(giftRequired) => put({ giftRequired })}
          />
          <Toggle
            label={t("customRequirement")}
            value={d.customRequirement ?? d.requirement === "custom"}
            onChange={(customRequirement) => put({ customRequirement })}
          />
        </Section>
      )}
      {event.type === "pocketStart" && (
        <RuleField
          field="rpType"
          label={t("fields.rpType")}
          data={{ ...d, rpType: d.rpType ?? 1 }}
          onChange={put}
          options={[1, 2, 3, 5].map((value) => ({
            value: String(value),
            label: t("pocketTypes." + value),
          }))}
        />
      )}
      {event.type === "rankSnapshot" && (
        <Pick
          label={t("rankKind")}
          value={d.rankKind ?? "both"}
          options={["both", "contribution", "guard"].map((value) => ({
            value,
            label: t("rankKinds." + value),
          }))}
          onChange={(v) =>
            put({ rankKind: v as "both" | "contribution" | "guard" })
          }
        />
      )}
      {event.type === "fans" && (
        <Toggle
          label={t("includeFansClub")}
          value={d.includeFansClub ?? false}
          onChange={(includeFansClub) => put({ includeFansClub })}
        />
      )}

      {gift && (
        <>
          {effectiveType === "blindGift" && (
            <Section title={t("events.blindGift")}>
              <GiftCatalogPicker
                exactId
                roomId={emoteRoom}
                categoryFilter="blind"
                kind="blind"
                value={
                  d.blindId
                    ? {
                        id: d.blindId,
                        name: d.blindName ?? "",
                        kind: "blind",
                        price: d.blindPrice,
                      }
                    : undefined
                }
                onChange={(g) =>
                  put({
                    blindId: g.id,
                    blindName: g.name,
                    blindPrice: g.price,
                    gifts: [],
                  })
                }
              />
              <p className="debug-hint">
                {d.blindName} · {d.blindPrice} {t("currencyYuan")}
              </p>
              <div className="debug-inline">
                <RuleField
                  field="boxes"
                  label={t("fields.boxes")}
                  data={{ ...d, boxes: d.boxes ?? 1 }}
                  min={1}
                  onChange={put}
                />
              </div>
            </Section>
          )}
          {effectiveType === "blindGift" ? (
            <BlindResults
              key={`${event.id}:${d.blindId}`}
              data={d}
              onChange={put}
              roomId={emoteRoom}
            />
          ) : (
            <>
              {
                <PlatformGifts
                  key={event.id}
                  free={effectiveType === "freeGift"}
                  data={d}
                  onChange={put}
                  roomId={emoteRoom}
                />
              }
              <GiftOptions
                mode={effectiveType === "freeGift" ? "free" : "gifts"}
                value={d.gifts ?? []}
                title={t("giftOptions")}
                onChange={(gifts) => put({ gifts })}
                roomId={emoteRoom}
              />
            </>
          )}
          <Section title={t("combo")}>
            <Toggle
              label={t("combo")}
              value={d.combo ?? false}
              onChange={(combo) => put({ combo })}
            />
            {d.combo && (
              <>
                <div className="debug-inline">
                  <RuleField
                    field="comboCount"
                    label={t("fields.comboCount")}
                    data={{ ...d, comboCount: d.comboCount ?? 1 }}
                    min={1}
                    onChange={put}
                  />
                  <RuleField
                    field="comboInterval"
                    label={t("fields.comboInterval")}
                    data={{ ...d, comboInterval: d.comboInterval ?? 200 }}
                    onChange={put}
                  />
                </div>
                <Choice
                  label={t("fields.comboMode")}
                  value={d.comboMode ?? "both"}
                  values={["both", "sends", "update"]}
                  onChange={(comboMode) => put({ comboMode })}
                />
              </>
            )}
          </Section>
        </>
      )}
      {event.type === "sc" && (
        <Section title={t("scPrice")}>
          <Pick
            label={t("scDurationMode")}
            value={d.scDurationMode ?? "custom"}
            options={["custom", "amount"].map((value) => ({
              value,
              label: t("durationModes." + value),
            }))}
            onChange={(v) => put({ scDurationMode: v as "custom" | "amount" })}
          />
          <ScAmounts data={d} onChange={put} />
          {d.scDurationMode !== "amount" && (
            <RuleField
              field="duration"
              label={t("fields.duration")}
              data={d}
              min={1}
              onChange={put}
            />
          )}
        </Section>
      )}
      {["warning", "cutOff", "lock"].includes(event.type) && (
        <RuleField
          field="reason"
          label={t("reason")}
          data={{
            ...d,
            reason:
              d.reason ??
              ([
                "直播间被超管警告",
                "直播间被超管切断",
                "直播间被封禁",
              ].includes(d.text ?? "")
                ? ""
                : (d.text ?? "")),
          }}
          onChange={put}
        />
      )}
      {event.type === "guardProfile" && (
        <Section title={t("guardComposition")}>
          <div className="debug-rule-fields">
            {(
              [
                "guardCaptainCount",
                "guardAdmiralCount",
                "guardGovernorCount",
              ] as const
            ).map((field, i) => (
              <RuleField
                key={field}
                field={field}
                label={t("guardIdentity" + i)}
                data={{
                  ...d,
                  [field]: d[field] ?? (i === 0 ? (d.roomGuardCount ?? 0) : 0),
                }}
                onChange={(patch) =>
                  put({
                    ...patch,
                    ...(d.guardCaptainCount === undefined
                      ? { guardCaptainCount: d.roomGuardCount ?? 0 }
                      : {}),
                    ...(typeof patch[field] === "number"
                      ? { [field]: patch[field] }
                      : {}),
                  })
                }
              />
            ))}
          </div>
          <p>
            {[
              "guardCaptainCount",
              "guardAdmiralCount",
              "guardGovernorCount",
            ].some(
              (field) => d.rules?.[field] && d.rules[field].mode !== "fixed",
            )
              ? t("guardTotalRules")
              : t("guardTotal", {
                  count:
                    (d.guardCaptainCount ?? d.roomGuardCount ?? 0) +
                    (d.guardAdmiralCount ?? 0) +
                    (d.guardGovernorCount ?? 0),
                })}
          </p>
        </Section>
      )}
      {(numericFields.length > 0 ||
        textFields.length > 0 ||
        selectFields.length > 0) && (
        <Section title={t("eventDetails")}>
          {selectFields.map(({ field, values }) =>
            ["guardAction", "guardUnit", "honorSource", "silentType"].includes(
              field,
            ) ? (
              <RuleField
                key={field}
                field={field}
                label={t("fields." + field)}
                data={d}
                onChange={put}
                options={values.map((value) => ({
                  value,
                  label: t(
                    "options." +
                      ((
                        {
                          开通: "guardOpen",
                          续费: "guardRenew",
                          升级: "guardUpgrade",
                          降级: "guardDowngrade",
                        } as Record<string, string>
                      )[value] ?? value),
                  ),
                }))}
              />
            ) : (
              <Pick
                key={field}
                label={t("fields." + field)}
                value={String(d[field] ?? values[0])}
                options={values.map((value) => ({
                  value,
                  label: t(
                    "options." +
                      ((
                        {
                          开通: "guardOpen",
                          续费: "guardRenew",
                          升级: "guardUpgrade",
                          降级: "guardDowngrade",
                        } as Record<string, string>
                      )[value] ?? value),
                  ),
                }))}
                onChange={(value) => put({ [field]: value })}
              />
            ),
          )}
          <div className="debug-rule-fields">
            {numericFields.map((field) => (
              <RuleField
                key={field}
                field={field}
                label={t("fields." + field)}
                data={{
                  ...d,
                  [field]: typeof d[field] === "number" ? d[field] : 0,
                }}
                step={
                  ["scPrice", "guardPrice", "totalPrice"].includes(field)
                    ? 0.01
                    : 1
                }
                onChange={put}
              />
            ))}
          </div>
          {textFields.map((field) => (
            <RuleField
              key={field}
              field={field}
              label={t("fields." + field)}
              data={{ ...d, [field]: String(d[field] ?? "") }}
              onChange={put}
            />
          ))}
        </Section>
      )}
      {event.type === "guard" && (
        <Section title={t("guard")}>
          <Toggle
            label={t("guardCoherent")}
            value={d.guardCoherent ?? false}
            onChange={(guardCoherent) => put({ guardCoherent })}
          />
          {d.guardMode !== "weighted" && (
            <RuleField
              field="guardLevel"
              data={d}
              onChange={put}
              label={t("fields.guardLevel")}
              options={[1, 2, 3].map((value) => ({
                value: String(value),
                label: t("guardLevels." + value),
              }))}
            />
          )}
          <Pick
            label={t("fields.previousGuardLevel")}
            value={
              d.previousGuardLevel === undefined
                ? "any"
                : String(d.previousGuardLevel)
            }
            options={[
              { value: "any", label: t("anyPreviousIdentity") },
              ...[0, 1, 2, 3].map((value) => ({
                value: String(value),
                label: t("guardLevels." + value),
              })),
            ]}
            onChange={(v) =>
              put({
                previousGuardLevel:
                  v === "any" ? undefined : (Number(v) as 0 | 1 | 2 | 3),
              })
            }
          />
          {d.guardMode === "weighted" &&
            [1, 2, 3].map((level) => (
              <Num
                key={level}
                label={t("guardLevels." + level)}
                value={d.guardWeights?.[level] ?? (level === 1 ? 100 : 0)}
                onChange={(weight) =>
                  put({
                    guardWeights: [0, 1, 2, 3].map((j) =>
                      j === level
                        ? weight
                        : (d.guardWeights?.[j] ?? (j === 1 ? 100 : 0)),
                    ),
                  })
                }
              />
            ))}
          {d.guardPriceMode !== "custom" && (
            <div className="debug-inline">
              {[1, 2, 3].map((level) => (
                <Num
                  key={level}
                  label={t("guardLevels." + level) + " · " + t("price")}
                  value={
                    d.guardPrices?.[level - 1] ?? [198, 1998, 19998][level - 1]
                  }
                  step={0.01}
                  onChange={(value) =>
                    put({
                      guardPrices: [0, 1, 2].map((i) =>
                        i === level - 1
                          ? value
                          : (d.guardPrices?.[i] ?? [198, 1998, 19998][i]),
                      ),
                    })
                  }
                />
              ))}
            </div>
          )}
          <EffectPicker
            data={d}
            onChange={put}
            currentGuardCount={currentGuardCount}
            roomId={emoteRoom}
            cookie={session?.cookie}
          />
        </Section>
      )}
      {event.type === "honor" && (
        <>
          <Toggle
            label={t("honorLinked")}
            value={d.honorLinked ?? true}
            onChange={(honorLinked) => put({ honorLinked })}
          />
          <EffectPicker
            data={d}
            onChange={put}
            currentGuardCount={currentGuardCount}
            roomId={emoteRoom}
            cookie={session?.cookie}
            honor
          />
        </>
      )}
      {event.type === "roomChange" && (
        <Section title={t("roomVariants")}>
          {(d.roomVariants ?? []).map((v, i) => (
            <div className="debug-candidate-row" key={v.id}>
              {(["title", "parentArea", "area"] as const).map((field) => (
                <Text
                  key={field}
                  label={t(
                    "fields." +
                      {
                        title: "roomTitle",
                        parentArea: "parentArea",
                        area: "area",
                      }[field],
                  )}
                  value={v[field]}
                  onChange={(value) =>
                    put({
                      roomVariants: d.roomVariants!.map((x, j) =>
                        j === i ? { ...x, [field]: value } : x,
                      ),
                    })
                  }
                />
              ))}
              <Num
                label={t("weight")}
                value={v.weight}
                onChange={(weight) =>
                  put({
                    roomVariants: d.roomVariants!.map((x, j) =>
                      j === i ? { ...x, weight } : x,
                    ),
                  })
                }
              />
              <Button
                variant="ghost"
                aria-label={t("remove")}
                onClick={() =>
                  put({
                    roomVariants: d.roomVariants!.filter((_, j) => j !== i),
                  })
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            onClick={() =>
              put({
                roomVariants: [
                  ...(d.roomVariants ?? []),
                  {
                    id: newDebugId(),
                    title: d.roomTitle ?? "",
                    parentArea: d.parentArea ?? "",
                    area: d.area ?? "",
                    weight: 100,
                  },
                ],
              })
            }
          >
            {t("addRoomVariant")}
          </Button>
        </Section>
      )}
      {event.type === "lotteryStart" &&
        (d.giftRequired ?? d.requirement === "gift") && (
          <GiftOptions
            title={t("requiredGift")}
            mode="requirement"
            value={d.requiredGift ? [d.requiredGift] : []}
            onChange={(gifts) => put({ requiredGift: gifts[gifts.length - 1] })}
          />
        )}
      {event.type === "pocketStart" && (
        <GiftOptions
          title={t("awards")}
          mode="awards"
          value={d.awards ?? []}
          onChange={(awards) => put({ awards })}
        />
      )}
      {award && (
        <Section title={t("winnerSettings")}>
          {d.winnerSource !== "all" && (
            <Pick
              label={t("participantFilter")}
              value={d.participantFilter ?? "source"}
              options={["source", "command", "gift"].map((value) => ({
                value,
                label: t("participantFilters." + value),
              }))}
              onChange={(v) =>
                put({ participantFilter: v as "source" | "command" | "gift" })
              }
            />
          )}
          <Toggle
            label={t("partialWinners")}
            value={d.partialWinners ?? false}
            onChange={(partialWinners) => put({ partialWinners })}
          />
          {event.type === "pocketAward" && (
            <Pick
              label={t("awardDistribution")}
              value={d.awardDistribution ?? "ordered"}
              options={["ordered", "random"].map((value) => ({
                value,
                label: t("options." + value),
              }))}
              onChange={(v) =>
                put({ awardDistribution: v as "ordered" | "random" })
              }
            />
          )}
          <Toggle
            label={t("fields.uniqueWinners")}
            value={d.uniqueWinners ?? true}
            onChange={(uniqueWinners) => put({ uniqueWinners })}
          />
          <Toggle
            label={t("fields.excludePreviousWinners")}
            value={d.excludePreviousWinners ?? false}
            onChange={(excludePreviousWinners) =>
              put({ excludePreviousWinners })
            }
          />
        </Section>
      )}
      {event.type === "reply" && (
        <Pick
          label={t("fields.replyGroupId")}
          value={d.replyGroupId ?? "all"}
          options={groups}
          onChange={(replyGroupId) => put({ replyGroupId })}
        />
      )}
      {[
        "block",
        "adminAdd",
        "adminRemove",
        "adminList",
        "lotteryAward",
        "pocketAward",
        "rankSnapshot",
      ].includes(event.type) && (
        <Pick
          label={t("fields.targetGroupId")}
          value={d.targetGroupId ?? "all"}
          options={groups}
          onChange={(targetGroupId) => put({ targetGroupId })}
        />
      )}
      {event.type === "sc" && (
        <Section title={t("fields.translation")}>
          <Choice
            label={t("fields.translationMode")}
            value={d.translationMode ?? "none"}
            values={["none", "sample", "custom"]}
            onChange={(translationMode) => put({ translationMode })}
          />
          {d.translationMode === "custom" && (
            <Text
              label={t("fields.translation")}
              multiline
              value={d.translation ?? ""}
              onChange={(translation) => put({ translation })}
            />
          )}
        </Section>
      )}
      {debugSourceTypes(event.type).length > 0 && (
        <Section title={t("sourceSelection")}>
          <Pick
            label={t("sourceConfig")}
            value={d.sourceEventId ?? "all"}
            options={[
              { value: "all", label: t("allPrevious") },
              ...config.events
                .filter(
                  (x) =>
                    debugSourceTypes(event.type).includes(x.type) &&
                    x.id !== event.id,
                )
                .map((x) => ({ value: x.id, label: x.name })),
            ]}
            onChange={(v) =>
              put({ sourceEventId: v === "all" ? undefined : v })
            }
          />
          <Pick
            label={t("sourcePolicy")}
            value={d.sourcePolicy ?? "latest"}
            options={["latest", "oldest", "random"].map((value) => ({
              value,
              label: t("sourcePolicies." + value),
            }))}
            onChange={(v) =>
              put({ sourcePolicy: v as "latest" | "oldest" | "random" })
            }
          />
        </Section>
      )}
      {!["guardProfile", "rankSnapshot", "lotteryEnd"].includes(event.type) && (
        <Section title={t("repeatEvents")}>
          <div className="debug-inline">
            <Toggle
              label={t("fields.duplicate")}
              value={d.duplicate ?? false}
              onChange={(duplicate) => put({ duplicate })}
            />
            {d.duplicate && (
              <Num
                label={t("fields.duplicateCount")}
                value={d.duplicateCount ?? 2}
                min={2}
                onChange={(duplicateCount) => put({ duplicateCount })}
              />
            )}
          </div>
        </Section>
      )}
    </div>
  );
}
