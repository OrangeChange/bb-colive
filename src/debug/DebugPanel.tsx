import { initializeDefaultDebugGifts, mergePreparedDebugConfig, needsDefaultDebugGift } from "./debugGiftResources";
import { loadGiftCatalogConfig } from "../protocol/gifts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Layers,
  Play,
  ClipboardList,
  Plus,
  Save,
  ArrowLeft,
  ChevronDown,
  MoreHorizontal,
  Pause,
  Square,
  Clock,
} from "lucide-react";
import { Button } from "../components/shadcn/button";
import { Badge } from "../components/shadcn/badge";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "../components/shadcn/tabs";
import { SelectionTools, SelectAll, SortHandle } from "./panel/ListActions";
import { reorderVisible, validateEventNames } from "./panel/interactionModel";
import { debugNeedsViewer } from "./debugRunValidation";
import { Input } from "../components/shadcn/input";
import { ScrollArea } from "../components/shadcn/scroll-area";
import { UiSelect } from "../components/ui/Select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../components/shadcn/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../components/shadcn/dropdown-menu";
import { useUiLanguage } from "../i18n/react";
import { uiText, type UiMessageKey } from "../i18n";
import type { DebugControlCommand, DebugControlReply } from "./debugControlProtocol";
import {
  createDefaultDebugLibrary,
  loadDebugLibrary,
  saveDebugConfig,
  saveDebugPreset,
  selectDebugLibrary,
  debugMissingRequirements,
  collectDebugRequirements,
  renameDebugConfig,
  renameDebugPreset,
  removeDebugConfig,
  removeDebugPreset,
  resolveDebugPresetConfigId,
  materializeDebugPresetOverrides,
  removeDebugEventReferences,
} from "./debugLibrary";
import {
  createDebugEventConfig,
  createDebugStep,
  getDebugStepEndMode,
  newDebugId,
  type DebugLibrary,
  type DebugEventKind,
  type DebugTestConfig,
  type DebugSendingPreset,
  type DebugRuntimeState,
  type DebugSendingStep,
  type DebugEventConfig,
  type DebugViewerGroup,
  type DebugRunRecord,
  type DebugIssue,
} from "./debugModel";
import { debugEventCategories } from "./debugCatalog";
import { EventEditor } from "./panel/EventEditor";
import { AudienceEditor } from "./panel/AudienceEditor";
import { validateDebugRun, debugIssueMessage } from "./debugRunValidation";
import { replaceDebugStepViewerGroup } from "./panel/panelModel";
import { debugPresetHasSavedReferences } from "./panel/presetSave";
import { RunRecords } from "./panel/RunRecords";
import { RecordDetails } from "./panel/RecordDetails";
import { StepEditor } from "./panel/StepEditor";
import {
  Num,
  Pick,
  Section,
  Text,
  Toggle,
  t,
  uniqueName,
} from "./panel/controls";
import "./debugPanel.css";

type Scope = "config" | "preset";
type Page = "directory" | "events" | "audience" | "sending" | "records";
type Confirmation = {
  title: string;
  items?: string[];
  replacement?: boolean;
  confirm: string;
  action: () => void | Promise<void>;
  alternative?: { label: string; action: () => void };
};
type NameAction = {
  scope: Scope;
  action: "save" | "rename";
  afterSave?: () => void;
  name: string;
};
const clone = <T,>(v: T): T => structuredClone(v);
const nav = [
  ["events", Layers],
  ["sending", Play],
  ["records", ClipboardList],
] as const;
export function DebugPanel({
  state,
  onCommand,
  outputLinks,
}: {
  state: DebugRuntimeState;
  onCommand: (command: DebugControlCommand) => Promise<DebugControlReply | void>;
  outputLinks?: ReactNode;
}) {
  useUiLanguage();
  const deleteReplacementRef = useRef("");
  const runStepNames = useRef<Record<string, string>>({});
  const namingErrorFocus = useRef("");
  const configScroll = useRef<Record<string, number>>({});
  const [library, setLibrary] = useState<DebugLibrary>(() =>
    loadDebugLibrary(),
  );
  const [preset, setPreset] = useState<DebugSendingPreset>(() =>
    clone(
      library.presets.find((p) => p.id === library.selectedPresetId) ??
        library.presets[0] ?? {
          id: newDebugId(),
          name: t("newPreset"),
          steps: [],
          repeats: 1,
          requirements: [],
        },
    ),
  );
  const [config, setConfig] = useState<DebugTestConfig>(() =>
    clone(
      library.configs.find(
        (c) =>
          c.id ===
          resolveDebugPresetConfigId(
            preset,
            library.configs,
            library.selectedConfigId,
          ),
      ) ??
        library.configs[0] ?? {
          ...createDefaultDebugLibrary().configs[0],
          id: newDebugId(),
          name: t("newConfig"),
          events: [],
        },
    ),
  );
  const [configBase, setConfigBase] = useState(() => JSON.stringify(config)),
    [presetBase, setPresetBase] = useState(() => JSON.stringify(preset));
  const [page, setPage] = useState<Page>("sending"),
    [editingEvent, setEditingEvent] = useState<string>(),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState<Confirmation>(),
    [naming, setNaming] = useState<NameAction>(),
    [query, setQuery] = useState(""),
    [category, setCategory] = useState("all"),
    [selected, setSelected] = useState<string[]>([]),
    [viewRecord, setViewRecord] = useState<DebugRunRecord>(),
    [openSteps, setOpenSteps] = useState<string[]>(() =>
      preset.steps.length === 1 ? [preset.steps[0].id] : [],
    ),
    [changingConfig, setChangingConfig] = useState(false),
    [deleteReplacement, setDeleteReplacement] = useState("");
  const [deletingEvents, setDeletingEvents] = useState<string[]>();
  const [noticeKind, setNoticeKind] = useState<"info" | "error">("info");
  const [addingTypes, setAddingTypes] = useState<DebugEventKind[]>([]);
  const activeRun = state.running || state.status === "paused";
  const [noticeIssues, setNoticeIssues] = useState<DebugIssue[]>([]);
  const reportedNotice = useRef("");
  const defaultGiftIds = config.events.filter(needsDefaultDebugGift).map(event => event.id).join("|");
  useEffect(() => {
    if (!state.connected || activeRun || !defaultGiftIds) return;
    let current = true;
    const configId = config.id;
    void loadGiftCatalogConfig(state.resourceRoomId ?? 0).then(catalog => {
      if (current) setConfig(value => value.id === configId ? initializeDefaultDebugGifts(value, catalog) : value);
    }, () => undefined);
    return () => { current = false; };
  }, [config.id, defaultGiftIds, state.resourceRoomId, state.connected, activeRun]);
  const reportedIssues = notice && notice === reportedNotice.current ? noticeIssues : [];
  const issueContent = (issue: DebugIssue) => {
    const target = config.events.find(event => event.id === issue.eventId);
    const text = debugIssueMessage(issue, config, preset);
    return target ? <Button variant="link" type="button" className="h-auto justify-start whitespace-normal p-0 text-left text-danger underline underline-offset-4" onClick={() => editEvent(target.id)}>{text}</Button> : text;
  };

  const configDirty =
      !library.configs.some((c) => c.id === config.id) ||
      JSON.stringify(config) !== configBase,
    presetDirty =
      !library.presets.some((p) => p.id === preset.id) ||
      JSON.stringify(preset) !== presetBase,
    missing = debugMissingRequirements(config, preset),
    event = config.events.find((e) => e.id === editingEvent);
  const report = (error: unknown) => {
    setNoticeKind("error");
    const issues = (error as { issues?: DebugIssue[] })?.issues?.map(issue => ({
      ...issue,
      stepId: issue.stepId ?? preset.steps.find(step => step.events.some(row => row.eventId === issue.eventId))?.id,
    }));
    setNoticeIssues(issues ?? []);
    const message = issues?.length
      ? issues.map(issue => debugIssueMessage(issue, config, preset)).join(" ")
      : error instanceof Error ? error.message : t("operationFailed");
    reportedNotice.current = issues?.length ? message : "";
    setNotice(message);
  };
  const command = async (c: DebugControlCommand) => {
    if (c.type === "send-one") {
      const target = c.config.events.find((e) => e.id === c.eventId),
        key = !target?.name.trim()
          ? "nameRequired"
          : c.config.events.some(
                (e) =>
                  e.id !== target.id && e.name.trim() === target.name.trim(),
              )
            ? "nameDuplicate"
            : undefined;
      if (key) {
        setPage("events");
        setEditingEvent(c.eventId);
        setNoticeKind("error");
        setNotice(t(key));
        requestAnimationFrame(() =>
          document
            .querySelector<HTMLInputElement>(
              '[data-debug-field="event-name"] input',
            )
            ?.focus(),
        );
        return;
      }
    }
    setBusy(true);
    setNoticeKind("info");
    setNotice("");
    try {
      const reply = await onCommand(c);
      if (reply?.config && "config" in c) setConfig(current => mergePreparedDebugConfig(current, c.config, reply.config!));
      if (c.type === "send-one")
        setNotice(
          t("testStarted", {
            name: c.config.events.find((e) => e.id === c.eventId)?.name ?? "",
          }),
        );
    } catch (error) {
      const prepared = (error as {config?: DebugTestConfig}).config;
      if (prepared && "config" in c) setConfig(current => mergePreparedDebugConfig(current, c.config, prepared));
      report(error);
    } finally {
      setBusy(false);
    }
  };
  function focusInvalid(selector: string) {
    if (naming) namingErrorFocus.current = selector;
    else
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(selector)?.focus(),
      );
  }
  function save(scope: Scope, named?: string, afterSave?: () => void) {
    const object = scope === "config" ? config : preset;
    if (
      !(scope === "config" ? library.configs : library.presets).some(
        (x) => x.id === object.id,
      ) &&
      !named
    ) {
      setNaming({ scope, action: "save", name: object.name, afterSave });
      return false;
    }
    const savedConfig = {
      ...config,
      ...(scope === "config" && named ? { name: named } : {}),
    };
    const savedPreset = {
      ...preset,
      ...(scope === "preset" && named ? { name: named } : {}),
    };
    try {
      if (scope === "config") {
        const issue = validateEventNames(savedConfig.events);
        if (issue) {
          setPage("events");
          setEditingEvent(issue.id);
          setNotice(t(issue.key));
          setNoticeKind("error");
          focusInvalid('[data-debug-field="event-name"] input');
          return false;
        }
        saveDebugConfig(savedConfig);
        const storedPreset = loadDebugLibrary().presets.find(
          (p) => p.id === preset.id,
        );
        if (storedPreset) setPresetBase(JSON.stringify(storedPreset));
        setConfig(savedConfig);
        setLibrary((l) => ({
          ...l,
          presets: loadDebugLibrary().presets,
          configs: l.configs.some((c) => c.id === config.id)
            ? l.configs.map((c) =>
                c.id === config.id ? clone(savedConfig) : c,
              )
            : [...l.configs, clone(savedConfig)],
        }));
        setConfigBase(JSON.stringify(savedConfig));
      } else {
        if (savedPreset.steps.some((step) => !step.name.trim())) {
          const step = savedPreset.steps.find((step) => !step.name.trim())!;
          focusInvalid(
            "#debug-step-" + CSS.escape(step.id) + " .debug-step-name",
          );
          setNotice(t("nameRequired"));
          setNoticeKind("error");
          setPage("sending");
          return false;
        }
        const converted = materializeDebugPresetOverrides(config, savedPreset);
        if (converted.changed) {
          setConfig(converted.config);
          setPreset(converted.preset);
        }
        if (
          !debugPresetHasSavedReferences(
            loadDebugLibrary().configs.find((c) => c.id === config.id),
            converted.preset,
          )
        ) {
          const missingReferences = converted.preset.steps.some((step) =>
            step.events.some(
              (row) =>
                !converted.config.events.some(
                  (event) => event.id === row.eventId,
                ),
            ),
          );
          setNotice(t(missingReferences ? "missingHint" : "saveSourceFirst"));
          setNoticeKind("error");
          return false;
        }

        const next = {
          ...converted.preset,
          configId: config.id,
          requirements: collectDebugRequirements(
            converted.config,
            converted.preset,
          ),
        };
        saveDebugPreset(next);
        setPreset(next);
        setLibrary((l) => ({
          ...l,
          presets: l.presets.some((p) => p.id === next.id)
            ? l.presets.map((p) => (p.id === next.id ? clone(next) : p))
            : [...l.presets, clone(next)],
        }));
        setPresetBase(JSON.stringify(next));
      }
      setNoticeKind("info");
      setNotice(t(scope === "config" ? "configSaved" : "presetSaved"));
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }
  function load(scope: Scope, id: string) {
    try {
      const stored = loadDebugLibrary();
      const targetPreset =
        scope === "preset" ? stored.presets.find((p) => p.id === id) : preset;
      const targetConfigId =
        scope === "config"
          ? id
          : resolveDebugPresetConfigId(
              targetPreset!,
              stored.configs,
              config.id,
            );
      const persistedConfigId = [
        targetConfigId,
        stored.selectedConfigId,
        stored.configs[0]?.id,
      ].find((value) => stored.configs.some((c) => c.id === value));
      const persistedPresetId = [
        scope === "preset" ? id : preset.id,
        stored.selectedPresetId,
        stored.presets[0]?.id,
      ].find((value) => stored.presets.some((p) => p.id === value));
      if (persistedConfigId && persistedPresetId)
        selectDebugLibrary(persistedConfigId, persistedPresetId);
      if (scope === "config") {
        const next = clone(library.configs.find((c) => c.id === id)!);
        setConfig(next);
        setConfigBase(JSON.stringify(next));
        setEditingEvent(undefined);
        setSelected([]);
        if (page === "sending") setPreset((p) => ({ ...p, configId: id }));
      } else {
        const next = clone(library.presets.find((p) => p.id === id)!);
        setPreset(next);
        setOpenSteps(next.steps.length === 1 ? [next.steps[0].id] : []);
        setPresetBase(JSON.stringify(next));
        const source = library.configs.find(
          (c) =>
            c.id ===
            resolveDebugPresetConfigId(next, library.configs, config.id),
        );
        if (source && source.id !== config.id) {
          setConfig(clone(source));
          setConfigBase(JSON.stringify(source));
          setSelected([]);
          setEditingEvent(undefined);
        }
      }
      setLibrary((l) => ({
        ...l,
        selectedConfigId:
          scope === "config"
            ? id
            : resolveDebugPresetConfigId(
                library.presets.find((p) => p.id === id)!,
                library.configs,
                config.id,
              ),
        selectedPresetId: scope === "preset" ? id : preset.id,
      }));
      setNotice("");
    } catch (error) {
      report(error);
    }
  }
  function select(scope: Scope, id: string, checkedConfig = false) {
    if (
      id === (scope === "config" ? config.id : preset.id) &&
      (scope === "config" || preset.configId === config.id)
    ) {
      if (page === "sending" && scope === "config" && preset.configId !== id)
        setPreset((p) => ({ ...p, configId: id }));
      return;
    }
    if (scope === "preset" && !checkedConfig && configDirty) {
      const next = library.presets.find((p) => p.id === id);
      if (
        next &&
        resolveDebugPresetConfigId(next, library.configs, config.id) !==
          config.id
      ) {
        setConfirm({
          title: t("unsaved"),

          confirm: t("saveSwitch"),
          action: () => {
            if (save("config", undefined, () => select(scope, id, true)))
              select(scope, id, true);
          },
          alternative: {
            label: t("discardSwitch"),
            action: () => select(scope, id, true),
          },
        });
        return;
      }
    }
    if (scope === "config" ? configDirty : presetDirty) {
      setConfirm({
        title: t("switchTitle", { scope: t(scope) }),

        confirm: t("saveSwitch"),
        action: () => {
          if (save(scope, undefined, () => load(scope, id))) load(scope, id);
        },
        alternative: {
          label: t("discardSwitch"),
          action: () => load(scope, id),
        },
      });
    } else load(scope, id);
  }
  function deleteLibrary(scope: Scope) {
    setDeleteReplacement("");
    deleteReplacementRef.current = "";
    const object = scope === "config" ? config : preset;
    setConfirm({
      title: t("delete") + " " + object.name,

      replacement: scope === "config",
      items:
        scope === "config"
          ? library.presets
              .filter((p) => p.configId === config.id)
              .map((p) => p.name)
          : [],
      confirm: t("delete"),
      action: () => {
        const remove = () => {
          try {
            if (scope === "config")
              removeDebugConfig(
                config.id,
                deleteReplacementRef.current || undefined,
              );
            else removeDebugPreset(preset.id);
            const next = loadDebugLibrary();
            setLibrary(next);
            if (scope === "config") {
              const value = next.configs.find(
                (c) => c.id === deleteReplacementRef.current,
              ) ??
                next.configs[0] ?? {
                  ...createDefaultDebugLibrary().configs[0],
                  id: newDebugId(),
                  name: t("newConfig"),
                  events: [],
                };
              setConfig(clone(value));
              setConfigBase(next.configs.length ? JSON.stringify(value) : "");
              setPreset((p) => ({ ...p, configId: value.id }));
              setSelected([]);
            } else {
              const value = next.presets[0] ?? {
                id: newDebugId(),
                name: t("newPreset"),
                steps: [],
                repeats: 1,
                requirements: [],
                configId: config.id,
              };
              setPreset(clone(value));
              setOpenSteps(value.steps.length === 1 ? [value.steps[0].id] : []);
              setPresetBase(next.presets.length ? JSON.stringify(value) : "");
              const source = next.configs.find(
                (c) =>
                  c.id ===
                  resolveDebugPresetConfigId(value, next.configs, config.id),
              );
              if (source && next.presets.some((p) => p.id === value.id))
                selectDebugLibrary(source.id, value.id);
              if (source && source.id !== config.id) {
                setConfig(clone(source));
                setConfigBase(JSON.stringify(source));
                setSelected([]);
                setEditingEvent(undefined);
              }
            }
          } catch (error) {
            report(error);
          }
        };
        const remaining = library.presets.find((p) => p.id !== preset.id);
        if (
          scope === "preset" &&
          configDirty &&
          remaining &&
          resolveDebugPresetConfigId(remaining, library.configs, config.id) !==
            config.id
        ) {
          setConfirm({
            title: t("unsaved"),

            confirm: t("saveSwitch"),
            action: () => {
              if (save("config", undefined, remove)) remove();
            },
            alternative: { label: t("discardSwitch"), action: remove },
          });
        } else remove();
      },
    });
  }
  function fresh(scope: Scope, copy: boolean) {
    const change = () => {
      if (scope === "config") {
        const next = {
          ...clone(copy ? config : createDefaultDebugLibrary().configs[0]),
          id: newDebugId(),
          name: copy ? config.name + " " + t("copySuffix") : t("newConfig"),
          ...(!copy ? { events: [] } : {}),
        };
        setConfig(next);

        setConfigBase("");
        setSelected([]);
        setEditingEvent(undefined);
      } else {
        setPreset({
          ...(copy
            ? clone(preset)
            : { steps: [], repeats: 1, requirements: [] }),
          id: newDebugId(),
          configId: config.id,
          name: copy ? preset.name + " " + t("copySuffix") : t("newPreset"),
        });
        setPresetBase("");
      }
    };
    if (scope === "config" ? configDirty : presetDirty)
      setConfirm({
        title: t("unsaved"),

        confirm: t("saveSwitch"),
        action: () => {
          if (save(scope, undefined, change)) change();
        },
        alternative: { label: t("discardSwitch"), action: change },
      });
    else change();
  }
  function name(scope: Scope) {
    setNaming({
      scope,
      action: "rename",
      name: scope === "config" ? config.name : preset.name,
    });
  }
  function commitName() {
    if (!naming?.name.trim()) return;
    const { scope, action, afterSave } = naming;
    const name = naming.name.trim();
    try {
      if (action === "save") {
        if (scope === "config") setConfig((c) => ({ ...c, name }));
        else setPreset((p) => ({ ...p, name }));
        if (save(scope, name)) afterSave?.();
      } else if (scope === "config") {
        renameDebugConfig(config.id, name);
        setConfig((c) => ({ ...c, name }));
        setConfigBase((b) => JSON.stringify({ ...JSON.parse(b), name }));
        setLibrary((l) => ({
          ...l,
          configs: l.configs.map((c) =>
            c.id === config.id ? { ...c, name } : c,
          ),
        }));
      } else {
        renameDebugPreset(preset.id, name);
        setPreset((p) => ({ ...p, name }));
        setPresetBase((b) => JSON.stringify({ ...JSON.parse(b), name }));
        setLibrary((l) => ({
          ...l,
          presets: l.presets.map((p) =>
            p.id === preset.id ? { ...p, name } : p,
          ),
        }));
      }
      setNaming(undefined);
    } catch (error) {
      report(error);
    }
  }
  function editEvent(id: string) {
    setPage("events");
    setEditingEvent(id);
    setNotice("");
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLInputElement>(
          '[data-debug-field="event-name"] input',
        )
        ?.focus(),
    );
  }
  const changeEvent = (id: string, patch: Partial<DebugEventConfig>) => {
    setNotice("");
    setConfig((c) => ({
      ...c,
      events: c.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  };
  const copyEvent = (e: DebugEventConfig) => {
    const next = {
      ...clone(e),
      id: newDebugId(),
      name: uniqueName(
        e.name + " " + t("copySuffix"),
        config.events.map((e) => e.name),
      ),
    };
    setConfig((c) => ({ ...c, events: [...c.events, next] }));
    editEvent(next.id);
  };
  function deleteEvents(ids: string[]) {
    setDeletingEvents(ids);
  }
  function deleteGroups(groups: DebugViewerGroup[]) {
    const ids = groups.map((g) => g.id),
      affectedEvents = config.events.filter(
        (e) =>
          ids.includes(e.viewerGroupId) ||
          ids.includes(e.data.targetGroupId ?? "") ||
          ids.includes(e.data.replyGroupId ?? ""),
      );
    const presets = [
      ...library.presets.filter(
        (p) => p.id !== preset.id && p.configId === config.id,
      ),
      preset,
    ];
    const refs = [
      ...groups.map((g) => g.name),
      ...affectedEvents.map((e) => e.name),
      ...presets.flatMap((p) =>
        p.steps
          .filter(
            (step) =>
              ids.includes(step.viewerGroupId) ||
              step.events.some(
                (row) =>
                  affectedEvents.some((e) => e.id === row.eventId) ||
                  ids.includes(row.overrides?.targetGroupId ?? "") ||
                  ids.includes(row.overrides?.replyGroupId ?? ""),
              ),
          )
          .map((step) => p.name + " · " + step.name),
      ),
    ];
    setConfirm({
      title: t("deleteGroup"),

      items: [...new Set(refs)],
      confirm: t("delete"),
      action: () => {
        setConfig((c) => ({
          ...c,
          groups: c.groups.filter((g) => !ids.includes(g.id)),
          anchorGroupId: ids.includes(c.anchorGroupId ?? "")
            ? undefined
            : c.anchorGroupId,
          events: c.events.map((e) => ({
            ...e,
            viewerGroupId: ids.includes(e.viewerGroupId)
              ? "all"
              : e.viewerGroupId,
            data: {
              ...e.data,
              ...(ids.includes(e.data.targetGroupId ?? "")
                ? { targetGroupId: "all" }
                : {}),
              ...(ids.includes(e.data.replyGroupId ?? "")
                ? { replyGroupId: "all" }
                : {}),
            },
          })),
        }));
        setPreset((p) => ({
          ...p,
          steps: p.steps.map((step) =>
            ids.reduce(
              (next, id) => replaceDebugStepViewerGroup(next, id, "all"),
              step,
            ),
          ),
        }));
      },
    });
  }
  function moveStep(source: string, target: string) {
    const next = {
      ...preset,
      steps: reorderVisible(
        preset.steps,
        preset.steps.map((s) => s.id),
        source,
        target,
      ),
    };
    setPreset(next);
    const issue = validateDebugRun(config, next).find((i) =>
      i.key.toLowerCase().includes("source"),
    );
    if (issue) {
      setNotice(uiText(issue.key as UiMessageKey, issue.params));
      setNoticeKind("error");
      if (issue.stepId)
        setOpenSteps((ids) => [...new Set([...ids, issue.stepId!])]);
    } else setNotice("");
  }
  function removeStep(s: DebugSendingStep) {
    const refs = preset.steps
      .filter(
        (x) =>
          x.viewerSourceStepId === s.id ||
          x.events.some(
            (e) => e.sourceStepId === s.id || e.participantStepId === s.id,
          ),
      )
      .map((x) => x.name);
    setConfirm({
      title: t("deleteStep"),

      items: refs,
      confirm: t("delete"),
      action: () => {
        setPreset((p) => ({
          ...p,
          steps: p.steps.filter((x) => x.id !== s.id),
        }));
      },
    });
  }
  function start() {
    const nameIssue = validateEventNames(config.events);
    if (nameIssue) {
      setPage("events");
      setEditingEvent(nameIssue.id);
      setNoticeKind("error");
      setNotice(t(nameIssue.key));
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLInputElement>(
            '[data-debug-field="event-name"] input',
          )
          ?.focus(),
      );
      return;
    }
    const unnamed = preset.steps.find((step) => !step.name.trim());
    if (unnamed) {
      setNotice(t("nameRequired"));
      setNoticeKind("error");
      setPage("sending");
      requestAnimationFrame(() =>
        document
          .getElementById("debug-step-" + unnamed.id)
          ?.querySelector<HTMLInputElement>(".debug-step-name")
          ?.focus(),
      );
      return;
    }

    if (preset.configId && preset.configId !== config.id) {
      setNotice(t("sourceConfigMissing"));
      setNoticeKind("error");
      setPage("sending");
      return;
    }
    runStepNames.current = Object.fromEntries(
      preset.steps.map((s) => [s.id, s.name]),
    );
    const prepared = materializeDebugPresetOverrides(config, preset);
    if (prepared.changed) {
      setConfig(prepared.config);
      setPreset(prepared.preset);
    }
    if (missing.length) {
      setNotice(t("missingHint"));
      setNoticeKind("error");
      return;
    }
    if (state.records.length || state.running) {
      setConfirm({
        title: t("restartTitle"),

        confirm: t("restart"),
        action: () =>
          command({
            type: "start",
            config: clone(prepared.config),
            preset: clone(prepared.preset),
          }),
      });
    } else
      void command({
        type: "start",
        config: clone(prepared.config),
        preset: clone(prepared.preset),
      });
  }
  function addStep(kind: "send" | "wait") {
    const s = {
      ...createDebugStep(t(kind === "wait" ? "wait" : "newStep")),
      kind,
    };
    setPreset((p) => ({ ...p, steps: [...p.steps, s] }));
    setOpenSteps((ids) => [...ids, s.id]);
  }
  const bar = (scope: Scope) => (
    <div className={"debug-library-bar debug-library-" + scope}>
      <strong>{t(scope)}</strong>
      <UiSelect
        ariaLabel={t(scope)}
        value={scope === "config" ? config.id : preset.id}
        options={[
          ...(scope === "config" ? library.configs : library.presets),
          ...(!(scope === "config" ? library.configs : library.presets).some(
            (x) => x.id === (scope === "config" ? config.id : preset.id),
          )
            ? [scope === "config" ? config : preset]
            : []),
        ].map((x) => ({ value: x.id, label: x.name }))}
        onValueChange={(id) => select(scope, id)}
      />
      <Button variant="outline" onClick={() => fresh(scope, false)}>
        <Plus />
        {t("new")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" aria-label={t("manage")}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => fresh(scope, true)}>
            {t("duplicate")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={
              !(scope === "config" ? library.configs : library.presets).some(
                (x) => x.id === (scope === "config" ? config.id : preset.id),
              )
            }
            onSelect={() => name(scope)}
          >
            {t("rename")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => deleteLibrary(scope)}>
            {t("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button onClick={() => save(scope)}>
        <Save />
        {t(scope === "config" ? "saveConfig" : "savePreset")}
      </Button>

      {(scope === "config" ? configDirty : presetDirty) && (
        <span className="debug-dirty">{t("unsaved")}</span>
      )}
    </div>
  );
  const visible = config.events.filter(
    (e) =>
      (category === "all" || e.type === category) &&
      (!query || e.name.toLowerCase().includes(query.toLowerCase())),
  );
  return (
    <div className="debug-panel">
      <div className="debug-workspace">
        <ScrollArea className="debug-nav-scroll">
          <nav className="debug-nav" aria-label={t("navigation")}>
            {nav.map(([id, Icon]) => (
              <Button
                key={id}
                variant="ghost"
                title={t(id === "events" ? "config" : "pages." + id)}
                aria-current={
                  (
                    id === "events"
                      ? ["events", "audience", "directory"].includes(page)
                      : page === id
                  )
                    ? "page"
                    : undefined
                }
                onClick={() => {
                  if (id === "sending" && preset.configId !== config.id)
                    select("preset", preset.id);
                  setPage(id);
                  setEditingEvent(undefined);
                  setNotice("");
                }}
              >
                <Icon />
                <span className="debug-nav-label">
                  {t(id === "events" ? "config" : "pages." + id)}
                </span>
              </Button>
            ))}
            {outputLinks && (
              <div className="debug-output-links">{outputLinks}</div>
            )}
          </nav>
        </ScrollArea>
        <ScrollArea className="debug-main">
          <main className={`debug-content debug-content-${page}`}>
            <Tabs
              className="debug-config-tabs"
              value={page === "audience" ? "audience" : "events"}
              onValueChange={(value) => {
                const viewport = document.querySelector<HTMLElement>(
                  '.debug-main [data-slot="scroll-area-viewport"]',
                );
                configScroll.current[page] = viewport?.scrollTop ?? 0;
                setPage(value as Page);
                setNotice("");
                requestAnimationFrame(() => {
                  if (viewport)
                    viewport.scrollTop = configScroll.current[value] ?? 0;
                });
              }}
            >
              <div className="debug-page-heading">
                <h2>
                  {t(
                    ["events", "audience", "directory"].includes(page)
                      ? "config"
                      : "pages." + page,
                  )}
                </h2>
              </div>
              {["events", "audience", "directory"].includes(page) && (
                <>
                  {bar("config")}
                  <TabsList variant="line" aria-label={t("config")}>
                    <TabsTrigger value="events">{t("eventConfig")}</TabsTrigger>
                    <TabsTrigger value="audience">{t("viewers")}</TabsTrigger>
                  </TabsList>
                </>
              )}
              {notice && (
                <p
                  role={noticeKind === "error" ? "alert" : "status"}
                  className={
                    "debug-feedback" +
                    (noticeKind === "error" ? " debug-error" : "")
                  }
                >
                  {reportedIssues.length ? reportedIssues.map((issue, index) => <span className="block" key={index}>{issueContent(issue)}</span>) : notice}
                </p>
              )}
              {page === "directory" && (
                <TabsContent value="events">
                  <div className="debug-add-toolbar">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setAddingTypes([]);
                        setPage("events");
                      }}
                    >
                      <ArrowLeft />
                      {t("backEvents")}
                    </Button>
                    <Button
                      disabled={!addingTypes.length}
                      onClick={() => {
                        setConfig((current) => {
                          const events = [...current.events];
                          for (const type of addingTypes)
                            events.push(
                              createDebugEventConfig(
                                type,
                                uniqueName(
                                  t("events." + type),
                                  events.map((e) => e.name),
                                ),
                              ),
                            );
                          return { ...current, events };
                        });
                        setAddingTypes([]);
                        setEditingEvent(undefined);
                        setPage("events");
                      }}
                    >
                      <Plus />
                      {t("addSelected", { count: addingTypes.length })}
                    </Button>
                  </div>
                  <SelectionTools
                    selected={addingTypes}
                    visible={debugEventCategories.flatMap((c) => [...c.types])}
                    onChange={(ids) => setAddingTypes(ids as DebugEventKind[])}
                  />
                  {debugEventCategories.map((category) => (
                    <Section
                      key={category.id}
                      title={t("categories." + category.id)}
                      leading={
                        <SelectAll
                          selected={addingTypes}
                          visible={[...category.types]}
                          label={uiText("debugPanel.selectCategory", {
                            name: t("categories." + category.id),
                          })}
                          onChange={(ids) =>
                            setAddingTypes(ids as DebugEventKind[])
                          }
                        />
                      }
                    >
                      <div className="debug-event-directory">
                        {category.types.map((type) => {
                          const count = config.events.filter(
                            (event) => event.type === type,
                          ).length;
                          return (
                            <div
                              className="debug-event-directory-item"
                              key={type}
                            >
                              <Toggle
                                label={t("events." + type)}
                                value={addingTypes.includes(type)}
                                onChange={(selected) =>
                                  setAddingTypes((items) =>
                                    selected
                                      ? [...items, type]
                                      : items.filter((item) => item !== type),
                                  )
                                }
                              />
                              <Badge
                                variant="outline"
                                aria-label={t("existingConfigCount", { count })}
                              >
                                {count}
                              </Badge>
                            </div>
                          );
                        })}
                      </div>
                    </Section>
                  ))}
                </TabsContent>
              )}
              {page === "events" && (
                <TabsContent value="events">
                  {event ? (
                    <>
                      <Section
                        title={t("events." + event.type)}
                        leading={
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              const id = event.id;
                              setEditingEvent(undefined);
                              requestAnimationFrame(() =>
                                document
                                  .querySelector<HTMLButtonElement>(
                                    `.debug-config-table [data-sort-id="${CSS.escape(id)}"] .debug-name-link`,
                                  )
                                  ?.focus(),
                              );
                            }}
                          >
                            <ArrowLeft />
                            {t("backEvents")}
                          </Button>
                        }
                        action={
                          <Button
                            variant="outline"
                            disabled={!state.connected || busy || activeRun}
                            onClick={() =>
                              void command({
                                type: "send-one",
                                config: clone(config),
                                eventId: event.id,
                              })
                            }
                          >
                            <Play />
                            {t("sendOne")}
                          </Button>
                        }
                      >
                        <Text
                          fieldId="event-name"
                          label={t("configName")}
                          value={event.name}
                          onChange={(name) => changeEvent(event.id, { name })}
                        />
                        {validateEventNames(config.events)?.id === event.id && (
                          <p className="debug-error" role="alert">
                            {t(validateEventNames(config.events)!.key)}
                          </p>
                        )}
                        <Toggle
                          label={t("enabled")}
                          value={event.enabled}
                          onChange={(enabled) =>
                            changeEvent(event.id, { enabled })
                          }
                        />
                        {debugNeedsViewer(event.type) && (
                          <Pick
                            label={t("audience")}
                            value={event.viewerGroupId}
                            options={[
                              { value: "all", label: t("allViewers") },
                              { value: "guards", label: t("guardViewers") },
                              ...config.groups.map((g) => ({
                                value: g.id,
                                label: g.name,
                              })),
                            ]}
                            onChange={(viewerGroupId) =>
                              changeEvent(event.id, { viewerGroupId })
                            }
                          />
                        )}
                      </Section>
                      <EventEditor
                        resourcesEnabled={state.connected}
                        currentGuardCount={
                          [...state.records]
                            .reverse()
                            .flatMap((r) => [
                              ...(r.updates ?? []).flatMap((u) =>
                                u.kind === "room"
                                  ? (u.state.roomGuardProfile?.guardCount ?? [])
                                  : [],
                              ),
                              ...r.events.flatMap(
                                (e) => e.guard?.roomGuardCount ?? [],
                              ),
                            ])[0]
                        }
                        resourceRoomId={state.resourceRoomId}
                        event={event}
                        config={config}
                        onChange={(data) => changeEvent(event.id, { data })}
                      />
                    </>
                  ) : (
                    <>
                      <div className="debug-toolbar">
                        <UiSelect
                          ariaLabel={t("filterType")}
                          value={category}
                          options={[
                            { value: "all", label: t("allTypes") },
                            ...Array.from(
                              new Set(config.events.map((e) => e.type)),
                            ).map((type) => ({
                              value: type,
                              label: t("events." + type),
                            })),
                          ]}
                          onValueChange={setCategory}
                        />
                        <Input
                          aria-label={t("searchConfig")}
                          placeholder={t("searchConfig")}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                        <Button
                          variant="outline"
                          onClick={() => setPage("directory")}
                        >
                          <Plus />
                          {t("addConfig")}
                        </Button>
                      </div>
                      <SelectionTools
                        selected={selected}
                        visible={visible.map((e) => e.id)}
                        onChange={setSelected}
                      />
                      {!!selected.length && (
                        <div className="debug-toolbar">
                          <Button
                            variant="outline"
                            onClick={() =>
                              setConfig((c) => ({
                                ...c,
                                events: c.events.map((e) =>
                                  selected.includes(e.id)
                                    ? { ...e, enabled: true }
                                    : e,
                                ),
                              }))
                            }
                          >
                            {t("enable")}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() =>
                              setConfig((c) => ({
                                ...c,
                                events: c.events.map((e) =>
                                  selected.includes(e.id)
                                    ? { ...e, enabled: false }
                                    : e,
                                ),
                              }))
                            }
                          >
                            {t("disable")}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => deleteEvents(selected)}
                          >
                            {t("delete")}
                          </Button>
                        </div>
                      )}
                      <div className="debug-table-wrap">
                        <table className="debug-table debug-config-table">
                          <thead>
                            <tr>
                              <th className="debug-sort-cell" />
                              <th className="debug-select-cell">
                                <SelectAll
                                  selected={selected}
                                  visible={visible.map((e) => e.id)}
                                  onChange={setSelected}
                                />
                              </th>
                              <th>{t("configName")}</th>
                              <th>{t("type")}</th>
                              <th>{t("enabled")}</th>
                              <th>{t("manage")}</th>
                            </tr>
                          </thead>
                          <tbody data-sort-list>
                            {visible.map((e) => {
                              return (
                                <tr key={e.id} data-sort-id={e.id}>
                                  <td className="debug-sort-cell">
                                    <SortHandle
                                      id={e.id}
                                      name={e.name}
                                      onMove={(source, target) =>
                                        setConfig((c) => ({
                                          ...c,
                                          events: reorderVisible(
                                            c.events,
                                            visible.map((e) => e.id),
                                            source,
                                            target,
                                          ),
                                        }))
                                      }
                                    />
                                  </td>
                                  <td>
                                    <Toggle
                                      label={t("selectNamed", { name: e.name })}
                                      value={selected.includes(e.id)}
                                      onChange={(value) =>
                                        setSelected(
                                          value
                                            ? [...selected, e.id]
                                            : selected.filter(
                                                (id) => id !== e.id,
                                              ),
                                        )
                                      }
                                    />
                                  </td>
                                  <td className="debug-name-cell">
                                    <Button
                                      variant="link"
                                      className="debug-name-link"
                                      title={e.name}
                                      onClick={() => editEvent(e.id)}
                                    >
                                      {e.name || t("nameRequired")}
                                    </Button>
                                  </td>
                                  <td>{t("events." + e.type)}</td>
                                  <td>
                                    <Toggle
                                      label={t("enabled")}
                                      value={e.enabled}
                                      onChange={(enabled) =>
                                        changeEvent(e.id, { enabled })
                                      }
                                    />
                                  </td>
                                  <td>
                                    <div className="debug-inline">
                                      <Button
                                        variant="ghost"
                                        disabled={
                                          !state.connected || busy || activeRun
                                        }
                                        onClick={() =>
                                          void command({
                                            type: "send-one",
                                            config: clone(config),
                                            eventId: e.id,
                                          })
                                        }
                                      >
                                        <Play />
                                        {t("sendOne")}
                                      </Button>

                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <Button
                                            variant="outline"
                                            size="icon-sm"
                                            aria-label={t("moreNamed", {
                                              name: e.name,
                                            })}
                                          >
                                            <MoreHorizontal />
                                          </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                          <DropdownMenuItem
                                            onSelect={() =>
                                              setEditingEvent(e.id)
                                            }
                                          >
                                            {t("rename")}
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onSelect={() => copyEvent(e)}
                                          >
                                            {t("duplicate")}
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onSelect={() =>
                                              deleteEvents([e.id])
                                            }
                                          >
                                            {t("delete")}
                                          </DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      {!visible.length && (
                        <p className="debug-empty">{t("emptyEvents")}</p>
                      )}
                    </>
                  )}
                </TabsContent>
              )}
              {page === "audience" && (
                <TabsContent value="audience">
                  <AudienceEditor
                    config={config}
                    onChange={setConfig}
                    onDelete={(group) => deleteGroups([group])}
                    onDeleteMany={deleteGroups}
                  />
                </TabsContent>
              )}
              {page === "sending" && (
                <>
                  {bar("preset")}
                  <div className="debug-config-source">
                    <span>{t("usingConfig", { name: config.name })}</span>
                    <Button
                      variant="outline"
                      onClick={() => setChangingConfig(true)}
                    >
                      {t("changeConfig")}
                    </Button>
                    <Button variant="outline" onClick={() => setPage("events")}>
                      {t("editConfig")}
                    </Button>
                  </div>

                  {preset.configId &&
                    !library.configs.some((c) => c.id === preset.configId) &&
                    preset.configId !== config.id && (
                      <p className="debug-error">{t("sourceConfigMissing")}</p>
                    )}
                  {!!missing.length && (
                    <Section title={t("missingTitle")}>
                      <p className="debug-error">{t("missingHint")}</p>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          const step = preset.steps.find((s) =>
                            s.events.some((row) =>
                              missing.some(
                                (reference) =>
                                  reference.eventId === row.eventId,
                              ),
                            ),
                          );
                          if (step) {
                            setOpenSteps((ids) => [
                              ...new Set([...ids, step.id]),
                            ]);
                            requestAnimationFrame(() =>
                              document
                                .getElementById("debug-step-" + step.id)
                                ?.scrollIntoView({ block: "nearest" }),
                            );
                          }
                        }}
                      >
                        {t("locateIssue")}
                      </Button>
                    </Section>
                  )}
                  {!preset.steps.length && (
                    <p className="debug-empty">{t("emptySteps")}</p>
                  )}
                  <div className="debug-step-list" data-sort-list>
                    {preset.steps.map((step, i) => (
                      <section
                        className="debug-step"
                        key={step.id}
                        id={"debug-step-" + step.id}
                        data-sort-id={step.id}
                      >
                        <div className="debug-step-heading">
                          <SortHandle
                            id={step.id}
                            name={step.name}
                            onMove={moveStep}
                          />
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("toggleStep", { name: step.name })}
                            aria-expanded={openSteps.includes(step.id)}
                            aria-controls={"debug-step-body-" + step.id}
                            onClick={() =>
                              setOpenSteps((ids) =>
                                ids.includes(step.id)
                                  ? ids.filter((id) => id !== step.id)
                                  : [...ids, step.id],
                              )
                            }
                          >
                            <ChevronDown
                              className={
                                openSteps.includes(step.id)
                                  ? ""
                                  : "debug-chevron-closed"
                              }
                            />
                          </Button>
                          {preset.steps.length > 1 && (
                            <span className="debug-step-index">{i + 1}</span>
                          )}
                          <Input
                            className="debug-step-name"
                            aria-label={t("stepName")}
                            aria-invalid={!step.name.trim()}
                            value={step.name}
                            onChange={(e) =>
                              setPreset((p) => ({
                                ...p,
                                steps: p.steps.map((s) =>
                                  s.id === step.id
                                    ? { ...s, name: e.target.value }
                                    : s,
                                ),
                              }))
                            }
                          />
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="icon-sm"
                                aria-label={t("moreNamed", { name: step.name })}
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onSelect={() => {
                                  const next = {
                                    ...clone(step),
                                    id: newDebugId(),
                                    name: uniqueName(
                                      step.name + " " + t("copySuffix"),
                                      preset.steps.map((s) => s.name),
                                    ),
                                    events: step.events.map((e) => ({
                                      ...clone(e),
                                      id: newDebugId(),
                                    })),
                                  };
                                  setPreset((p) => ({
                                    ...p,
                                    steps: [
                                      ...p.steps.slice(0, i + 1),
                                      next,
                                      ...p.steps.slice(i + 1),
                                    ],
                                  }));
                                  setOpenSteps((ids) => [...ids, next.id]);
                                }}
                              >
                                {t("duplicate")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() =>
                                  step.events.length
                                    ? removeStep(step)
                                    : setPreset((p) => ({
                                        ...p,
                                        steps: p.steps.filter(
                                          (s) => s.id !== step.id,
                                        ),
                                      }))
                                }
                              >
                                {t("remove")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                        {!step.name.trim() && (
                          <p className="debug-error">{t("nameRequired")}</p>
                        )}
                        {!openSteps.includes(step.id) && (
                          <p className="debug-hint debug-step-preview">
                            {step.kind === "wait"
                              ? t("waitSummary", { seconds: step.waitSeconds })
                              : getDebugStepEndMode(step) === "duration"
                                ? t("durationSummary", {
                                    minutes: step.minutes,
                                  })
                                : t("sendSummary", {
                                    count: step.events.reduce(
                                      (n, e) => n + e.count,
                                      0,
                                    ),
                                    mode: t("options." + step.mode),
                                  })}
                          </p>
                        )}
                        {openSteps.includes(step.id) && (
                          <div
                            id={"debug-step-body-" + step.id}
                            className="debug-step-body"
                          >
                            {validateDebugRun(config, preset)
                              .filter((issue) => issue.stepId === step.id)
                              .filter(issue => !(issue.key === "debugPanel.issue.giftRequired" && config.events.some(event => event.id === issue.eventId && needsDefaultDebugGift(event))))
                              .filter(issue => !reportedIssues.some(reported => reported.eventId === issue.eventId && reported.stepId === issue.stepId))
                              .map((issue, index) => (
                                <p
                                  key={index}
                                  className="debug-error"
                                  role="alert"
                                >
                                  {issueContent(issue)}
                                </p>
                              ))}
                            <StepEditor
                              step={step}
                              config={config}
                              preset={preset}
                              onChange={(next) =>
                                setPreset((p) => ({
                                  ...p,
                                  steps: p.steps.map((s) =>
                                    s.id === next.id ? next : s,
                                  ),
                                }))
                              }
                              onEditEvent={editEvent}
                            />
                          </div>
                        )}
                      </section>
                    ))}
                  </div>
                  <div className="debug-toolbar">
                    <Button variant="outline" onClick={() => addStep("send")}>
                      <Plus />
                      {t("addStep")}
                    </Button>
                    <Button variant="outline" onClick={() => addStep("wait")}>
                      <Clock />
                      {t("addWait")}
                    </Button>
                    <Num
                      label={t("repeats")}
                      value={preset.repeats}
                      min={1}
                      onChange={(repeats) =>
                        setPreset((p) => ({ ...p, repeats }))
                      }
                    />
                  </div>
                </>
              )}
              {page === "records" && (
                <>
                  <Section title={t("currentRun")}>
                    <p>
                      {state.configName} · {state.presetName}
                    </p>

                    <p className="debug-hint">
                      {t("deliveredCount", { count: state.eventCount })}
                    </p>
                  </Section>
                  <RunRecords
                    records={state.records}
                    onDetails={setViewRecord}
                  />
                </>
              )}
            </Tabs>
          </main>
        </ScrollArea>
      </div>
      <footer className="debug-footer">
        <div className="debug-run-summary">
          <strong role="status">
            {t("status." + state.status)}
            {state.status !== "idle" && (
              <>
                {" "}
                ·{" "}
                {state.total !== null && state.total > 0
                  ? t("runProgress", { done: state.sent, total: state.total })
                  : t("sentCount", { count: state.sent })}
              </>
            )}
          </strong>
          <span>
            {state.status !== "idle" && state.configName ? (
              <>
                {state.configName} · {state.presetName}
                {activeRun && runStepNames.current[state.stepId ?? ""]
                  ? " · " + runStepNames.current[state.stepId ?? ""]
                  : ""}
                {state.rounds > 1
                  ? " · " +
                    t("roundProgress", {
                      round: state.round,
                      total: state.rounds,
                    })
                  : ""}
              </>
            ) : page !== "sending" ? (
              state.connected ? (
                t("debugReady")
              ) : (
                ""
              )
            ) : (
              t(
                preset.steps.some(
                  (s) =>
                    s.kind === "send" && getDebugStepEndMode(s) === "duration",
                )
                  ? "executionDurationSummary"
                  : "executionSummary",
                {
                  steps: preset.steps.length,
                  count:
                    preset.repeats *
                    preset.steps.reduce(
                      (n, s) => n + s.events.reduce((v, e) => v + e.count, 0),
                      0,
                    ),
                },
              )
            )}
          </span>
          {!state.connected && <span>{t("notConnected")}</span>}
        </div>
        <div className="debug-inline">
          {page === "sending" &&
            state.status !== "running" &&
            state.status !== "paused" && (
              <Button disabled={!state.connected || busy} onClick={start}>
                <Play />
                {t("start")}
              </Button>
            )}
          {state.status === "running" && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void command({ type: "pause" })}
            >
              <Pause />
              {t("pause")}
            </Button>
          )}
          {state.status === "paused" && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void command({ type: "resume" })}
            >
              <Play />
              {t("resume")}
            </Button>
          )}
          {(state.status === "running" || state.status === "paused") && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                setConfirm({
                  title: t("endTitle"),

                  confirm: t("end"),
                  action: () => command({ type: "end" }),
                })
              }
            >
              <Square />
              {t("end")}
            </Button>
          )}
        </div>
        {state.issue && (
          <p className="debug-error" role="alert">
            {debugIssueMessage(state.issue, config, preset)}
            <Button
              variant="ghost"
              onClick={() => {
                if (state.issue?.eventId && config.events.some(event => event.id === state.issue!.eventId)) { editEvent(state.issue.eventId); return; }
                setPage("sending");
                const id = state.issue?.stepId;
                if (id) {
                  setOpenSteps((ids) => [...new Set([...ids, id])]);
                  requestAnimationFrame(() =>
                    document
                      .getElementById("debug-step-" + id)
                      ?.scrollIntoView({ block: "nearest" }),
                  );
                }
              }}
            >
              {t("locateIssue")}
            </Button>
          </p>
        )}
      </footer>
      <Dialog open={changingConfig} onOpenChange={setChangingConfig}>
        <DialogContent className="debug-name-dialog debug-overlay">
          <DialogHeader>
            <DialogTitle>{t("changeConfig")}</DialogTitle>
          </DialogHeader>
          <Pick
            label={t("config")}
            value={
              library.configs.some((c) => c.id === preset.configId)
                ? preset.configId!
                : ""
            }
            options={library.configs.map((c) => ({
              value: c.id,
              label: c.name,
            }))}
            onChange={(id) => {
              select("config", id);
              setChangingConfig(false);
            }}
          />

          <DialogFooter>
            <Button variant="outline" onClick={() => setChangingConfig(false)}>
              {t("cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!naming}
        onOpenChange={(open) => !open && setNaming(undefined)}
      >
        <DialogContent
          className="debug-name-dialog debug-overlay"
          onCloseAutoFocus={(event) => {
            if (namingErrorFocus.current) {
              event.preventDefault();
              const selector = namingErrorFocus.current;
              namingErrorFocus.current = "";
              requestAnimationFrame(() =>
                document.querySelector<HTMLElement>(selector)?.focus(),
              );
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {t(naming?.action ?? "new")} {t(naming?.scope ?? "config")}
            </DialogTitle>
          </DialogHeader>
          <Text
            label={t("name")}
            value={naming?.name ?? ""}
            onChange={(name) => setNaming((v) => (v ? { ...v, name } : v))}
          />

          <DialogFooter>
            <Button variant="outline" onClick={() => setNaming(undefined)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={
                !naming?.name.trim() ||
                (naming.scope === "config"
                  ? library.configs
                  : library.presets
                ).some(
                  (x) =>
                    x.name === naming.name.trim() &&
                    (naming.action !== "rename" ||
                      x.id !==
                        (naming.scope === "config" ? config.id : preset.id)),
                )
              }
              onClick={commitName}
            >
              {t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!confirm}
        onOpenChange={(open) => !open && !busy && setConfirm(undefined)}
      >
        <DialogContent className="debug-name-dialog debug-overlay">
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
          </DialogHeader>

          {confirm?.replacement && (
            <Pick
              label={t("replacement")}
              value={deleteReplacement || "missing"}
              options={[
                { value: "missing", label: t("leaveMissing") },
                ...library.configs
                  .filter((c) => c.id !== config.id)
                  .map((c) => ({ value: c.id, label: c.name })),
              ]}
              onChange={(v) => {
                const id = v === "missing" ? "" : v;
                setDeleteReplacement(id);
                deleteReplacementRef.current = id;
              }}
            />
          )}

          {!!confirm?.items?.length && (
            <div className="debug-reference-list">
              <strong>{t("affected")}</strong>
              {confirm.items.map((item, i) => (
                <p key={i}>{item}</p>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setConfirm(undefined)}
            >
              {t("cancel")}
            </Button>
            {confirm?.alternative && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  const action = confirm.alternative!.action;
                  setConfirm(undefined);
                  action();
                }}
              >
                {confirm.alternative.label}
              </Button>
            )}
            <Button
              disabled={busy}
              onClick={async () => {
                const current = confirm;
                setConfirm(undefined);
                await current?.action();
              }}
            >
              {confirm?.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deletingEvents}
        onOpenChange={(open) => !open && setDeletingEvents(undefined)}
      >
        <DialogContent className="debug-name-dialog debug-overlay">
          <DialogHeader>
            <DialogTitle>{t("deleteEvents")}</DialogTitle>
          </DialogHeader>

          <div className="debug-reference-list">
            <strong>{t("affected")}</strong>
            {config.events
              .filter((e) => deletingEvents?.includes(e.id))
              .map((e) => (
                <p key={e.id}>{e.name}</p>
              ))}
            {[
              ...library.presets.filter(
                (p) => p.id !== preset.id && p.configId === config.id,
              ),
              preset,
            ].flatMap((p) =>
              p.steps
                .filter((s) =>
                  s.events.some((e) => deletingEvents?.includes(e.eventId)),
                )
                .map((s) => (
                  <p key={p.id + s.id}>
                    {p.id === preset.id ? t("currentDraft") : t("otherPreset")}
                    ：{p.name} · {s.name}
                  </p>
                )),
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeletingEvents(undefined)}
            >
              {t("cancel")}
            </Button>
            <Button
              onClick={() => {
                const removed = deletingEvents ?? [];
                setPreset((current) =>
                  !current.configId || current.configId === config.id
                    ? removeDebugEventReferences(config, current, removed)
                    : current,
                );
                setConfig((current) => ({
                  ...current,
                  events: current.events
                    .filter((e) => !removed.includes(e.id))
                    .map((e) =>
                      removed.includes(e.data.sourceEventId ?? "")
                        ? {
                            ...e,
                            data: { ...e.data, sourceEventId: undefined },
                          }
                        : e,
                    ),
                }));
                setSelected([]);
                setEditingEvent(undefined);
                setDeletingEvents(undefined);
              }}
            >
              {t("delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!viewRecord}
        onOpenChange={(open) => !open && setViewRecord(undefined)}
      >
        <DialogContent className="debug-dialog debug-overlay">
          <DialogHeader>
            <DialogTitle>{viewRecord?.eventName}</DialogTitle>
          </DialogHeader>
          <div className="debug-dialog-body">
            {viewRecord && <RecordDetails record={viewRecord} />}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewRecord(undefined)}>
              {t("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
