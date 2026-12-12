import { EventArrangementFields } from "./EventArrangementFields";
import type { EventArrangement } from "../events/eventArrangement";
import { ThemeNumberInput } from "./ThemeNumberInput";
import { Checkbox } from "./shadcn/checkbox";
import { Button } from "./shadcn/button";
import { useUiLanguage } from "../i18n/react.ts";
import { uiText } from "../i18n/index.ts";
import { Popover, PopoverTrigger, PopoverContent, PopoverArrow } from "./shadcn/popover";
import { Shuffle, Filter, Sun, Moon, Pause, Play, RotateCcw, Check } from "lucide-react";
import "./stylePreviewToolbar.css";
import { UiSelect, type UiSelectOption } from "./ui/Select.tsx";
import { ThemeColorField } from "./ThemeColorField.tsx";

export type StylePreviewMotion = "static" | "design" | "dynamic";
export type StylePreviewScheme = "system" | "light" | "dark";

export interface StylePreviewToolbarProps {
  arrangement?: EventArrangement;
  onBurst?: () => void;
  onSampleTranslation?: () => void;
  onArrangementChange?: (value: EventArrangement) => void;
  eventOptions: readonly UiSelectOption[];
  eventValues: readonly string[];
  onEventsChange: (values: string[]) => void;
  eventDisabled?: boolean;
  scheme: StylePreviewScheme;
  motion: StylePreviewMotion;
  supportedMotions?: readonly StylePreviewMotion[];
  playing?: boolean;
  speed?: number;
  background: string;
  width: number;
  error?: boolean;
  onSchemeChange: (value: StylePreviewScheme) => void;
  onMotionChange: (value: StylePreviewMotion) => void;
  onPlayingChange?: () => void;
  onRestart?: () => void;
  onSpeedChange?: (value: number) => void;
  onBackgroundChange: (value: string) => void;
  onWidthChange: (value: number) => void;
}

export function StylePreviewToolbar(props: StylePreviewToolbarProps) {
  useUiLanguage();
  const supportedMotions = props.supportedMotions ?? [
    "static",
    "design",
    "dynamic",
  ];
  const choices = props.eventOptions.filter(
    (option) => option.value !== "all" && option.value !== "混合流",
  );
  const selected = props.eventValues;
  const changeEvents = props.onEventsChange;
  return (
    <div className="native-preview-toolbar ui-type-control compact-preview-toolbar">
      <div className="native-preview-toolbar-row is-secondary">
        <div
          className="native-preview-control-group native-preview-motion-group"
          role="group"
          aria-label={uiText("stylePreviewToolbar.aria_label")}
        >
          {(
            [
              ["static", uiText("stylePreviewToolbar.StylePreviewToolbar")],
              ["design", uiText("stylePreviewToolbar.StylePreviewToolbar2")],
              ["dynamic", uiText("stylePreviewToolbar.StylePreviewToolbar3")],
            ] as const
          ).map(([value, label]) => (
            <Button variant="outline"
              type="button"
              key={value}
              disabled={!supportedMotions.includes(value)}
              aria-pressed={props.motion === value}
              className={props.motion === value ? "is-active" : ""}
              onClick={() => props.onMotionChange(value)}
            >
              {label}
            </Button>
          ))}
        </div>
        {props.motion === "dynamic" && (
          <div
            className="preview-playback-controls"
            role="group"
            aria-label={uiText("stylePreviewToolbar.aria_label2")}
          >
            <Button variant="ghost"
              type="button"
              className="preview-icon-button"
              title={props.playing ? uiText("stylePreviewToolbar.title") : uiText("stylePreviewToolbar.title2")}
              aria-label={props.playing ? uiText("stylePreviewToolbar.aria_label3") : uiText("stylePreviewToolbar.aria_label4")}
              onClick={props.onPlayingChange}
            >
              {props.playing ? <Pause size={16} /> : <Play size={16} />}
            </Button>
            <Button variant="ghost"
              type="button"
              className="preview-icon-button"
              title={uiText("stylePreviewToolbar.title3")}
              aria-label={uiText("stylePreviewToolbar.aria_label5")}
              onClick={props.onRestart}
            >
              <RotateCcw size={16} />
            </Button>
            <UiSelect
              ariaLabel={uiText("stylePreviewToolbar.ariaLabel")}
              size="compact"
              value={String(props.speed ?? 1)}
              onValueChange={(value) => props.onSpeedChange?.(Number(value))}
              options={[0.5, 1, 1.5, 2, 2.5, 3].map((value) => ({
                value: String(value),
                label: `${value}×`,
              }))}
            />
          </div>
        )}
        {props.onArrangementChange && <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" type="button" aria-label={uiText("arrangement.title")} title={uiText("arrangement.title")}
              className={`preview-icon-button ${props.arrangement?.mode === "random" ? "is-active" : ""}`}>
              <Shuffle size={16} />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="event-arrangement-popover" align="end" sideOffset={6}>
            <EventArrangementFields value={props.arrangement} onChange={props.onArrangementChange} />
            {props.arrangement?.mode === "random" && props.motion === "dynamic" && <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={props.onBurst}>{uiText("arrangement.burst")}</Button>
              {props.onSampleTranslation && <Button type="button" variant="outline" onClick={props.onSampleTranslation}>{uiText("arrangement.translate")}</Button>}
            </div>}
          </PopoverContent>
        </Popover>}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost"
              type="button"
              className={`preview-icon-button preview-event-filter${selected.length ? " is-active" : ""}`}
              title={
                selected.length
                  ? uiText("stylePreviewToolbar.title4", { value: selected.join("、") })
                  : uiText("stylePreviewToolbar.title5")
              }
              aria-label={uiText("stylePreviewToolbar.aria_label6")}
              disabled={props.eventDisabled}
            >
              <Filter size={16} />
              {selected.length > 0 && <span className="preview-filter-dot" />}
            </Button>
          </PopoverTrigger>

            <PopoverContent
              className="preview-event-popover"
              sideOffset={6}
              align="end"
              aria-label={uiText("stylePreviewToolbar.aria_label6")}
            >
              <div className="preview-event-filter-heading">
                <span>{uiText("stylePreviewToolbar.StylePreviewToolbar4")}</span>
                <Button variant="outline"
                  type="button"
                  aria-pressed={!selected.length}
                  className={`preview-filter-all${!selected.length ? " is-active" : ""}`}
                  onClick={() => changeEvents([])}
                >
                  {!selected.length && <Check size={14} aria-hidden="true" />}
                  {uiText("stylePreviewToolbar.StylePreviewToolbar5")}</Button>
              </div>
              {choices.map((option) => (
                <label key={option.value}>
                  <Checkbox

                    checked={selected.includes(option.value)}
                    onCheckedChange={() => {
                      const current = [...selected];
                      const next = current.includes(option.value)
                        ? current.filter((value) => value !== option.value)
                        : [...current, option.value];
                      changeEvents(next.length === choices.length ? [] : next);
                    }}
                  />
                  {option.label}
                </label>
              ))}
              <PopoverArrow className="preview-event-popover-arrow" />
            </PopoverContent>

        </Popover>
      </div>
      <div className="native-preview-toolbar-row is-canvas">
        <div className="native-preview-canvas-color" title={uiText("stylePreviewToolbar.title6")}>
          <ThemeColorField
            opaque
            allowTransparent
            label={uiText("stylePreviewToolbar.label")}
            value={props.background}
            onChange={props.onBackgroundChange}
          />
        </div>
        <Button variant="ghost"
          type="button"
          className="preview-icon-button preview-scheme-toggle"
          title={
            props.scheme === "dark"
              ? uiText("stylePreviewToolbar.title7")
              : uiText("stylePreviewToolbar.title8")
          }
          aria-label={props.scheme === "dark" ? uiText("stylePreviewToolbar.aria_label7") : uiText("stylePreviewToolbar.aria_label8")}
          aria-pressed={props.scheme === "dark"}
          onClick={() =>
            props.onSchemeChange(props.scheme === "dark" ? "light" : "dark")
          }
        >
          {props.scheme === "dark" ? <Moon size={16} /> : <Sun size={16} />}
        </Button>
        <label className="native-preview-width" title={uiText("stylePreviewToolbar.title9")}>
          <ThemeNumberInput
            label={uiText("stylePreviewToolbar.aria_label9")}
            min={160}
            max={1920}
            value={props.width}
            onChange={props.onWidthChange}
          />
          <span className="native-preview-width-unit">px</span>
        </label>
      </div>
      {props.error && (
        <span className="native-preview-status is-error">{uiText("stylePreviewToolbar.StylePreviewToolbar6")}</span>
      )}
    </div>
  );
}
