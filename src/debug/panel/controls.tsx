import "./debugConfigFields.css";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Input } from "../../components/shadcn/input";
import { Textarea } from "../../components/shadcn/textarea";
import { Checkbox } from "../../components/shadcn/checkbox";
import { UiSelect } from "../../components/ui/Select";
import { SettingsChoiceControl } from "../../components/SettingsChoiceControl";
import { uiText } from "../../i18n";
import { debugMessageKeys } from "./messages";

export const t = (key: string, params?: Record<string, string | number>) =>
  uiText(debugMessageKeys[key], params);
export function Section({
  title,
  children,
  action,
  fieldId,
  leading,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  fieldId?: string;
  leading?: ReactNode;
}) {
  return (
    <section className="debug-section" data-debug-field={fieldId}>
      <div className="debug-section-head">
        <div className="debug-section-title">
          {leading}
          <h3>{title}</h3>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Row({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="debug-row">
      <span className="debug-row-label">{label}</span>
      <div className="debug-row-value">{children}</div>
    </div>
  );
}
export function Text({
  label,
  value,
  onChange,
  multiline = false,
  fieldId,
  hideLabel = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  hideLabel?: boolean;
  fieldId?: string;
}) {
  const id = useId();
  return (
    <label className="debug-field" htmlFor={id} data-debug-field={fieldId}>
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      {multiline ? (
        <Textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
export function Num({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  hideLabel = false,
  fieldId,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hideLabel?: boolean;
  fieldId?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const [restored, setRestored] = useState(false);
  const feedbackId = `${id}-feedback`;
  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);
  return (
    <label
      className="debug-number-field"
      htmlFor={id}
      data-debug-field={fieldId}
    >
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      <Input
        id={id}
        type="number"
        className="debug-number"
        min={min}
        max={max}
        step={step}
        value={draft}
        aria-describedby={restored ? feedbackId : undefined}
        onFocus={() => {
          setFocused(true);
          setRestored(false);
        }}
        onBlur={(event) => {
          setRestored(
            !event.currentTarget.value.trim() ||
              event.currentTarget.validity.badInput ||
              event.currentTarget.validity.rangeUnderflow ||
              event.currentTarget.validity.rangeOverflow,
          );
          setFocused(false);
          setDraft(String(value));
        }}
        onChange={(e) => {
          setRestored(false);
          setDraft(e.target.value);
          const n = e.target.valueAsNumber;
          if (
            Number.isFinite(n) &&
            !e.target.validity.rangeUnderflow &&
            !e.target.validity.rangeOverflow
          )
            onChange(n);
        }}
      />
      {restored && (
        <small id={feedbackId} role="status" className="debug-hint">
          {t("numberRestored", { value })}
        </small>
      )}
    </label>
  );
}
export function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="debug-toggle" htmlFor={id}>
      <Checkbox
        id={id}
        checked={value}
        onCheckedChange={(v) => onChange(v === true)}
      />
      <span>{label}</span>
    </label>
  );
}
export function Pick({
  label,
  value,
  options,
  onChange,
  hideLabel = false,
}: {
  hideLabel?: boolean;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div className="debug-select-field">
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      <UiSelect
        ariaLabel={label}
        value={value}
        options={options}
        placeholder={t("select")}
        onValueChange={onChange}
      />
    </div>
  );
}
export function Choice<T extends string | number>({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: T;
  values: readonly T[];
  onChange: (v: T) => void;
}) {
  return (
    <Row label={label}>
      <SettingsChoiceControl
        label={label}
        value={value}
        options={values.map((value) => ({
          value,
          label: t("options." + value),
        }))}
        onChange={onChange}
      />
    </Row>
  );
}
export function moveItem<T>(items: T[], index: number, delta: number) {
  const result = [...items];
  [result[index], result[index + delta]] = [
    result[index + delta],
    result[index],
  ];
  return result;
}
export function uniqueName(name: string, names: string[]) {
  let result = name,
    i = 2;
  while (names.includes(result)) result = `${name} ${i++}`;
  return result;
}
