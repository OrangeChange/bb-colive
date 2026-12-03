import { useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import { Textarea } from "../../components/shadcn/textarea";
import { newDebugId, type DebugContentSet, type DebugEventData } from "../debugModel";
import { resolveDebugContent, getDebugContentTemplate, formatDebugContentTemplate, parseDebugContentTemplate, debugContentSetAliases, debugContentTemplateProblem } from "../debugContent";
import { UiSelect } from "../../components/ui/Select";
import { Choice, Num, Section, Text, t, uniqueName } from "./controls";
import { SortHandle } from "./ListActions";
import { reorderVisible } from "./interactionModel";
import "./contentEditor.css";

function Lines({ label, value, placeholder, onChange }: {
  label: string;
  value: string[];
  placeholder: string;
  onChange: (lines: string[]) => void;
}) {
  const id = useId();
  return <label className="debug-field debug-content-lines" htmlFor={id}>
    <span>{label}</span>
    <Textarea id={id} rows={7} value={value.join("\n")} placeholder={placeholder}
      onChange={(event) => onChange(event.target.value.split(/\r?\n/))} />
  </label>;
}

export function ContentEditor({ data, type, onChange }: {
  data: DebugEventData;
  type: "chat" | "reply" | "sc";
  onChange: (patch: Partial<DebugEventData>) => void;
}) {
  const sets = data.contentSets ?? [];
  const templateInput = useRef<HTMLTextAreaElement>(null);
  const insertionEnd = useRef<number | undefined>(undefined);
  const templateId = useId();
  const templateText = formatDebugContentTemplate(data);
  const templateProblem = debugContentTemplateProblem(data);
  const mode = data.contentMode === "command" ? "fixed" : data.contentMode ?? "fixed";
  const change = (patch: Partial<DebugEventData>) => onChange({
    ...(mode === "compose" && data.contentTemplate === undefined ? { contentTemplate: getDebugContentTemplate(data) } : {}),
    ...patch,
  });
  const [selectedId, setSelectedId] = useState<string>();
  const selected = sets.find((set) => set.id === selectedId) ?? sets[0];
  const [preview, setPreview] = useState<{ source: DebugContentSet[]; mode: string; template: DebugEventData["contentTemplate"]; text: string; translation: string }>();
  const cursors = useRef(new Map<string, number>());
  const update = (id: string, patch: Partial<DebugContentSet>) =>
    change({
      contentSets: sets.map((set) => set.id === id ? { ...set, ...patch } : set),
      ...(patch.name !== undefined && data.contentTemplate ? { contentTemplate: data.contentTemplate.map((part) => part.kind === "set" && part.setId === id ? { ...part, name: patch.name! } : part) } : {}),
    });
  const candidates = (set: DebugContentSet) => set.messages.flatMap((text, index) =>
    text.trim() ? [{ text, translation: set.translations?.[index] ?? "" }] : []);
  const eligible = sets.filter((set) => candidates(set).length && set.weight > 0);
  const canPreview = mode === "compose"
    ? !templateProblem
    : eligible.length > 0;
  const generate = () => {
    const result = resolveDebugContent(data, "preview", cursors.current);
    setPreview({ source: sets, mode, template: data.contentTemplate, text: result.text, translation: result.translation ?? "" });
  };
  return <Section title={t("content")}>
    <Choice label={t("contentMode")} value={mode} values={["fixed", "sets", "compose"]}
      onChange={(contentMode) => change({ contentMode, ...(contentMode === "compose" ? { contentTemplate: getDebugContentTemplate(data) } : {}), ...(data.contentMode === "command" ? { text: data.command ?? "" } : {}) })} />
    {mode === "compose" && <div className="debug-template-editor">
      <div className="debug-template-heading">
        <label htmlFor={templateId}>{t("contentTemplate")}</label>
        <UiSelect ariaLabel={t("insertContentSet")} value="" placeholder={t("insertContentSet")}
          options={debugContentSetAliases(sets).map((set) => ({ value: set.id, label: set.alias }))}
          onCloseAutoFocus={(event) => {
            if (insertionEnd.current === undefined) return;
            event.preventDefault();
            const position = insertionEnd.current;
            insertionEnd.current = undefined;
            templateInput.current?.focus();
            templateInput.current?.setSelectionRange(position, position);
          }}
          onValueChange={(id) => {
            const set = debugContentSetAliases(sets).find((set) => set.id === id);
            if (!set) return;
            const field = templateInput.current;
            const start = field?.selectionStart ?? templateText.length;
            const end = field?.selectionEnd ?? start;
            const token = `{${set.alias}}`;
            change({ contentTemplate: parseDebugContentTemplate(templateText.slice(0, start) + token + templateText.slice(end), data) });
            insertionEnd.current = start + token.length;
          }} />
      </div>
      <Textarea ref={templateInput} id={templateId} rows={3} value={templateText}
        onChange={(event) => change({ contentTemplate: parseDebugContentTemplate(event.target.value, data) })} />
    </div>}
    {mode === "fixed" ? <Text label={t("body")} multiline
      value={data.contentMode === "command" ? data.command ?? "" : data.text ?? ""}
      onChange={(text) => change({ contentMode: "fixed", text })} /> : <>
      <div className="debug-content-toolbar">
        <span>{t("contentSets")}</span>
        <Button variant="outline" size="sm" onClick={() => {
          const set: DebugContentSet = { id: newDebugId(), name: uniqueName(t("newSet"), sets.map((set) => set.name)), weight: 100, order: "random", messages: [""] };
          change({ contentSets: [...sets, set] });
          setSelectedId(set.id);
        }}><Plus />{t("addSet")}</Button>
      </div>
      <div className="debug-content-workspace">
        <div className="debug-content-list" data-sort-list role="group" aria-label={t("contentSets")}>
          {sets.map((set, index) => <div className="debug-content-list-row" key={set.id} data-sort-id={set.id}>
            <SortHandle id={set.id} name={set.name} onMove={(source, target) => change({ contentSets: reorderVisible(sets, sets.map((set) => set.id), source, target) })} />
            <Button variant={selected?.id === set.id ? "secondary" : "ghost"} className="debug-content-select"
              aria-pressed={selected?.id === set.id} onClick={() => setSelectedId(set.id)}>
              <span>{index + 1}. {set.name}</span><span className="debug-content-count">{candidates(set).length}</span>
            </Button>
          </div>)}
          {!sets.length && <p className="debug-hint">{t("contentSetsEmpty")}</p>}
        </div>
        {selected && <div className="debug-content-current" key={selected.id}>
          <div className="debug-content-identity">
            <Text label={t("setName")} value={selected.name} onChange={(name) => update(selected.id, { name })} />
            <Button variant="ghost" size="icon-sm" aria-label={t("removeNamed", { name: selected.name })}
              onClick={() => { const index = sets.indexOf(selected); change({ contentSets: sets.filter((set) => set.id !== selected.id) }); setSelectedId(sets[index + 1]?.id ?? sets[index - 1]?.id); }}><Trash2 /></Button>
          </div>
          <div className="debug-content-options">
            {mode === "sets" && <Num label={t("weight")} value={selected.weight} onChange={(weight) => update(selected.id, { weight })} />}
            <Choice label={t("order")} value={selected.order} values={["random", "sequential"]} onChange={(order) => update(selected.id, { order })} />
          </div>
          <div className={type === "sc" ? "debug-content-paired" : undefined}>
            <Lines label={t("contentCandidates")} value={selected.messages} placeholder={t("contentCandidatesPlaceholder")}
              onChange={(messages) => update(selected.id, { messages })} />
            {type === "sc" && <Lines label={t("pairedTranslation")} value={selected.translations ?? []}
              placeholder={t("contentTranslationsPlaceholder")} onChange={(translations) => update(selected.id, { translations })} />}
          </div>
        </div>}
      </div>
      <div className="debug-content-preview">
        <Button variant="outline" size="sm" disabled={!canPreview} onClick={generate}>{t("contentGeneratePreview")}</Button>
        {!canPreview && <span className="debug-hint">{mode === "compose" && templateProblem ? t(templateProblem.key.replace("debugPanel.", ""), templateProblem.params) : t("contentNoCandidates")}</span>}
        {preview?.source === sets && preview.mode === mode && preview.template === data.contentTemplate && <output aria-live="polite" className="debug-content-result">
          <span>{preview.text}</span>
          {type === "sc" && preview.translation && <span className="debug-hint">{preview.translation}</span>}
        </output>}
      </div>
    </>}
  </Section>;
}
