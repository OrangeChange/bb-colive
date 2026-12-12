import { useRef, type PointerEvent } from "react";
import { uiText } from "../i18n/index.ts";
import { EVENT_ANIMATION_PRESET_OPTIONS } from "../eventDisplaySettings.ts";
import { defaultArrangement, type EventArrangement, type Rect } from "../events/eventArrangement.ts";
import { SettingsChoiceControl } from "./SettingsChoiceControl";
import { ThemeNumberInput } from "./ThemeNumberInput";
import { UiSelect } from "./ui/Select";
import "./eventArrangement.css";

function RegionEditor({ region, onChange }: { region: Rect; onChange: (region: Rect) => void }) {
  const drag = useRef<{ x: number; y: number; start: Rect; resize: boolean } | null>(null);
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { x, y, start, resize } = drag.current;
    const bounds = event.currentTarget.getBoundingClientRect();
    const dx = Math.round((event.clientX - x) * 100 / bounds.width);
    const dy = Math.round((event.clientY - y) * 100 / bounds.height);
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
    onChange(resize ? { ...start, width: clamp(start.width + dx, 5, 100 - start.x), height: clamp(start.height + dy, 5, 100 - start.y) }
      : { ...start, x: clamp(start.x + dx, 0, 100 - start.width), y: clamp(start.y + dy, 0, 100 - start.height) });
  }
  return <div className="event-reserve-editor">
    <div className="event-reserve-plane" onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}>
      <div className="event-reserve-box" style={{ left: region.x + "%", top: region.y + "%", width: region.width + "%", height: region.height + "%" }}
        onPointerDown={event => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, start: region, resize: event.target !== event.currentTarget };
        }}><span /></div>
    </div>
    <small>{uiText("arrangement.draw")}</small>
  </div>;
}

export function EventArrangementFields({ value = defaultArrangement, onChange }: {
  value?: EventArrangement; onChange: (value: EventArrangement) => void;
}) {
  const random = value.mode === "random";
  const update = (patch: Partial<EventArrangement>) => onChange({ ...value, ...patch });
  const choices = EVENT_ANIMATION_PRESET_OPTIONS.map(option => random && option.value === "lift"
    ? { ...option, label: uiText("arrangement.rise") } : option);
  return <section className="event-arrangement-fields">
    <h3>{uiText("arrangement.title")}</h3>
    <div><span>{uiText("arrangement.mode")}</span>
      <SettingsChoiceControl label={uiText("arrangement.mode")} value={value.mode} onChange={mode => update({ mode })}
        options={[{ value: "list", label: uiText("arrangement.list") }, { value: "random", label: uiText("arrangement.random") }]} />
    </div>
    <label>{uiText("arrangement.animation")}
      <UiSelect ariaLabel={uiText("arrangement.animation")} value={value.animation} onValueChange={animation => update({ animation: animation as EventArrangement["animation"] })}
        options={[{ value: "follow", label: uiText("arrangement.follow") }, ...choices]} />
    </label>
    {random && <>
      <label>{uiText("arrangement.time")}<ThemeNumberInput label={uiText("arrangement.time")} value={value.seconds} min={1} max={300} onChange={seconds => update({ seconds })} /></label>
      <label>{uiText("arrangement.limit")}<ThemeNumberInput label={uiText("arrangement.limit")} value={value.limit} min={1} max={50} onChange={limit => update({ limit: Math.round(limit) })} /></label>
      <label>{uiText("arrangement.reserve")}
        <UiSelect ariaLabel={uiText("arrangement.reserve")} value={value.reserve} onValueChange={reserve => update({ reserve: reserve as EventArrangement["reserve"] })}
          options={(["none", "center", "left", "right", "custom"] as const).map(key => ({ value: key, label: uiText(`arrangement.${key}`) }))} />
      </label>
      {value.reserve === "custom" ? <RegionEditor region={value.region} onChange={region => update({ region })} /> :
        value.reserve !== "none" && <label>{uiText("arrangement.percent")}<ThemeNumberInput label={uiText("arrangement.percent")} value={value.percent} min={1} max={80} onChange={percent => update({ percent })} /></label>}
      <small>{uiText("arrangement.hint")}</small>
    </>}
  </section>;
}
