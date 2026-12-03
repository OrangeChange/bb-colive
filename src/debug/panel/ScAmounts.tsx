import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import { newDebugId, type DebugEventData } from "../debugModel";
import { Num, Pick, t } from "./controls";
import { SortHandle } from "./ListActions";
import { reorderVisible } from "./interactionModel";
import { debugScAmountOptions } from "../debugValueRules";
export function ScAmounts({
  data,
  onChange,
}: {
  data: DebugEventData;
  onChange: (patch: Partial<DebugEventData>) => void;
}) {
  const amounts = debugScAmountOptions(data),
    order = data.scAmountOrder ?? data.rules?.scPrice?.order ?? "random";
  const put = (scAmounts: NonNullable<DebugEventData["scAmounts"]>) =>
    onChange({ scAmounts, scAmountOrder: order });
  const update = (id: string, patch: Partial<(typeof amounts)[number]>) =>
    put(amounts.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <div className="debug-sc-amounts" data-debug-field="scPrice">
      <Pick
        label={t("order")}
        value={order}
        options={["random", "sequential"].map((value) => ({
          value,
          label: t("options." + value),
        }))}
        onChange={(v) =>
          onChange({
            scAmounts: amounts,
            scAmountOrder: v as "random" | "sequential",
          })
        }
      />
      <div data-sort-list="sc-amounts">
        {amounts.map((item, i) => (
          <div className="debug-sc-fields" data-sort-id={item.id} key={item.id}>
            {amounts.length > 1 ? (
              <SortHandle
                id={item.id}
                name={t("amountItem", { index: i + 1 })}
                onMove={(source, target) =>
                  put(
                    reorderVisible(
                      amounts,
                      amounts.map((x) => x.id),
                      source,
                      target,
                    ),
                  )
                }
              />
            ) : null}
            <Pick
              label={t("amountType")}
              value={item.kind}
              options={[
                { value: "fixed", label: t("fixedAmount") },
                { value: "range", label: t("amountRange") },
              ]}
              onChange={(kind) =>
                update(item.id, {
                  kind: kind as "fixed" | "range",
                  max: item.min,
                })
              }
            />
            <Num
              label={item.kind === "fixed" ? t("scPrice") : t("rangeFrom")}
              value={item.min}
              min={0.01}
              step={0.01}
              onChange={(min) =>
                update(item.id, {
                  min,
                  ...(item.kind === "fixed" ? { max: min } : {}),
                })
              }
            />
            {item.kind === "range" ? (
              <Num
                label={t("rangeTo")}
                value={item.max}
                min={0.01}
                step={0.01}
                onChange={(max) => update(item.id, { max })}
              />
            ) : null}
            {order === "random" ? (
              <Num
                label={t("weight")}
                value={item.weight}
                onChange={(weight) => update(item.id, { weight })}
              />
            ) : null}
            <Button
              type="button"
              variant="ghost"
              aria-label={t("removeAmount", { index: i + 1 })}
              onClick={() => put(amounts.filter((x) => x.id !== item.id))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
      <div className="debug-inline">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            put([
              ...amounts,
              {
                id: newDebugId(),
                kind: "fixed",
                min: 30,
                max: 30,
                weight: 100,
              },
            ])
          }
        >
          <Plus />
          {t("addAmount")}
        </Button>
        {[2, 30, 50, 100, 500, 1000, 2000].map((value) => (
          <Button
            key={value}
            type="button"
            variant="outline"
            aria-label={t("addAmountValue", { value })}
            onClick={() =>
              put([
                ...amounts,
                {
                  id: newDebugId(),
                  kind: "fixed",
                  min: value,
                  max: value,
                  weight: 100,
                },
              ])
            }
          >
            +¥{value}
          </Button>
        ))}
      </div>
    </div>
  );
}
