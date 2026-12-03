import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import type { DebugEventData, DebugValueRule } from "../debugModel";
import type { ReactNode } from "react";
import { Text, Num, Pick, t } from "./controls";

export function RuleField({
  field,
  label,
  data,
  onChange,
  options,
  min = 0,
  step = 1,
  renderFixed,
}: {
  field: string;
  label: string;
  data: DebugEventData;
  onChange: (v: Partial<DebugEventData>) => void;
  options?: { value: string; label: string }[];
  min?: number;
  step?: number;
  renderFixed?: ReactNode;
}) {
  const value =
    (data as Record<string, unknown>)[field] ?? options?.[0]?.value ?? 0;
  const numeric = typeof value === "number",
    rule = data.rules?.[field],
    mode = rule?.mode ?? "fixed";
  const put = (patch: Partial<DebugValueRule>) =>
    onChange({
      rules: { ...data.rules, [field]: { mode, ...rule, ...patch } },
    });
  const input = (
    v: string | number,
    change: (v: string | number) => void,
    name: string,
    hideLabel = false,
  ) =>
    options ? (
      <Pick
        label={name}
        hideLabel={hideLabel}
        value={String(v)}
        options={options}
        onChange={(v) => change(numeric ? Number(v) : v)}
      />
    ) : numeric ? (
      <Num
        label={name}
        hideLabel={hideLabel}
        value={Number(v)}
        min={min}
        step={step}
        onChange={change}
      />
    ) : (
      <Text
        label={name}
        hideLabel={hideLabel}
        multiline={field === "reason"}
        value={String(v)}
        onChange={change}
      />
    );
  return (
    <div className="debug-rule-field" data-debug-field={field}>
      <div className="debug-rule-heading">
        <strong>{label}</strong>
        <Pick
          label={t("valueMode")}
          value={mode}
          options={[
            { value: "fixed", label: t("options.fixed") },
            ...(numeric && !options
              ? [{ value: "range", label: t("options.range") }]
              : []),
            { value: "candidates", label: t("options.candidates") },
          ]}
          onChange={(v) =>
            put({
              mode: v as DebugValueRule["mode"],
              ...(v === "range"
                ? { min: Number(value), max: Number(value) }
                : {}),
              ...(v === "candidates" && !rule?.values?.length
                ? {
                    values: [{ value: value as string | number, weight: 100 }],
                    order: "random",
                  }
                : {}),
            })
          }
        />
      </div>
      {mode === "fixed" &&
        (renderFixed ??
          input(
            value as string | number,
            (v) => onChange({ [field]: v }),
            label,
            true,
          ))}
      {mode === "range" && (
        <div className="debug-inline">
          <Num
            label={t("rangeFrom")}
            value={rule?.min ?? Number(value)}
            min={min}
            step={step}
            onChange={(min) => put({ min })}
          />
          <Num
            label={t("rangeTo")}
            value={rule?.max ?? Number(value)}
            min={min}
            step={step}
            onChange={(max) => put({ max })}
          />
        </div>
      )}
      {mode === "candidates" && (
        <>
          <Pick
            label={t("order")}
            value={rule?.order ?? "random"}
            options={["random", "sequential"].map((value) => ({
              value,
              label: t("options." + value),
            }))}
            onChange={(v) => put({ order: v as "random" | "sequential" })}
          />
          {(rule?.values ?? []).map((item, i) => (
            <div className="debug-candidate-row" key={i}>
              {input(
                item.value,
                (v) =>
                  put({
                    values: rule!.values!.map((x, j) =>
                      i === j ? { ...x, value: v } : x,
                    ),
                  }),
                label,
                true,
              )}
              {rule?.order !== "sequential" && (
                <Num
                  label={t("weight")}
                  value={item.weight}
                  onChange={(weight) =>
                    put({
                      values: rule!.values!.map((x, j) =>
                        i === j ? { ...x, weight } : x,
                      ),
                    })
                  }
                />
              )}
              <Button
                variant="ghost"
                aria-label={t("remove")}
                onClick={() =>
                  put({ values: rule!.values!.filter((_, j) => i !== j) })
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
                values: [
                  ...(rule?.values ?? []),
                  { value: value as string | number, weight: 100 },
                ],
              })
            }
          >
            <Plus />
            {t("addCandidate")}
          </Button>
        </>
      )}
    </div>
  );
}
