import { uiText } from "../i18n/index.ts";
import { EVENT_ANIMATION_PRESET_OPTIONS } from "../eventDisplaySettings.ts";
import { defaultArrangement, type EventArrangement } from "../events/eventArrangement.ts";
import { SettingsChoiceControl } from "./SettingsChoiceControl";
import { ThemeNumberInput } from "./ThemeNumberInput";
import { UiSelect } from "./ui/Select";
import "./eventArrangement.css";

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
    {random && <>
      <label>{uiText("arrangement.animation")}
        <UiSelect ariaLabel={uiText("arrangement.animation")} value={value.animation} onValueChange={animation => update({ animation: animation as EventArrangement["animation"] })}
          options={[{ value: "follow", label: uiText("arrangement.follow") }, ...choices]} />
      </label>
      <label>{uiText("arrangement.time")}<ThemeNumberInput label={uiText("arrangement.time")} value={value.seconds} min={1} max={300} onChange={seconds => update({ seconds })} /></label>
      <label>{uiText("arrangement.limit")}<ThemeNumberInput label={uiText("arrangement.limit")} value={value.limit} min={1} max={100} onChange={limit => update({ limit: Math.round(limit) })} /></label>
      <label>{uiText("arrangement.maxWidth")}
        <ThemeNumberInput label={uiText("arrangement.maxWidth")} value={value.maxWidth ?? defaultArrangement.maxWidth}
          min={160} max={1920} onChange={maxWidth => update({ maxWidth: Math.round(maxWidth) })} />
      </label>
      <label>{uiText("arrangement.reserve")}
        <UiSelect ariaLabel={uiText("arrangement.reserve")} value={value.reserve} onValueChange={reserve => update({ reserve: reserve as EventArrangement["reserve"] })}
          options={(["none", "center", "left", "right", "custom"] as const).map(key => ({ value: key, label: uiText(`arrangement.${key}`) }))} />
      </label>
      {value.reserve === "custom" ? <small>{uiText("arrangement.draw")}</small> :
        value.reserve !== "none" && <label>{uiText("arrangement.percent")}<ThemeNumberInput label={uiText("arrangement.percent")} value={value.percent} min={1} max={80} onChange={percent => update({ percent })} /></label>}
      <small>{uiText("arrangement.hint")}</small>
    </>}
  </section>;
}
