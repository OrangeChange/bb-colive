import { completeDebugEventData } from "./debugEventDefaults.ts";
import { recordOperation } from '../diagnostics/operationDiagnostics.ts';
import type {
  DebugLibrary,
  DebugTestConfig,
  DebugSendingPreset,
  DebugRequirement,
} from "./debugModel.ts";
import {
  createDebugViewerGroup,
  createDebugEventConfig,
  createDebugStep,
  newDebugId,
} from "./debugModel.ts";
type DebugStorage = Pick<Storage, "getItem" | "setItem">;
const CONFIG_KEY = "bb-colive-debug-configs",
  PRESET_KEY = "bb-colive-debug-presets";
export function createDefaultDebugLibrary(): DebugLibrary {
  const groups = [
    "普通观众",
    "舰长观众",
    "高荣耀低粉丝牌",
    "低荣耀高粉丝牌",
  ].map((name, i) => {
    const g = createDebugViewerGroup(name);
    return {
      ...g,
      id: "debug-group-" + i,
      count: [60, 20, 10, 10][i],
      weight: [60, 20, 10, 10][i],
      guard: ([0, 1, 2, 0] as const)[i],
      glory: { ...g.glory, value: [10, 25, 45, 3][i] },
      medalLevel: { ...g.medalLevel, value: [5, 20, 3, 30][i] },
    };
  });
  const chat = {
    ...createDebugEventConfig("chat", "日常聊天"),
    id: "debug-chat",
    data: {
      contentMode: "sets" as const,
      contentSets: [
        {
          id: "ordinary",
          name: "普通聊天",
          weight: 100,
          order: "random" as const,
          messages: ["晚上好", "这首歌好听", "今天状态不错"],
        },
      ],
    },
  };
  const song = {
    ...createDebugEventConfig("chat", "弹幕点歌"),
    id: "debug-song",
    data: { contentMode: "fixed" as const, text: "点歌 晴天 - 周杰伦" },
  };
  const gift = {
    ...createDebugEventConfig("gift", "送礼上车"),
    id: "debug-gift",
    data: {
      giftNature: "normal" as const,
      gifts: [],
    },
  };
  const blind = {
    ...createDebugEventConfig("blindGift", "盲盒连送"),
    id: "debug-blind",
    viewerGroupId: "guards",
    data: {
      giftNature: "blind" as const,
      blindId: 0,
      blindName: "",
      blindPrice: 0,
      boxes: 1,
      combo: true,
      comboCount: 3,
      comboInterval: 200,
      comboMode: "both" as const,
      gifts: [],
    },
  };
  const sc = {
    ...createDebugEventConfig("sc", "感谢留言"),
    id: "debug-sc",
    data: {
      scPrice: 30,
      text: "谢谢主播，继续加油",
      contentMode: "fixed" as const,
      duration: 60,
    },
  };
  const signup = {
    ...createDebugEventConfig("chat", "送礼后报名"),
    id: "debug-signup",
    data: { contentMode: "fixed" as const, text: "上车" },
  };
  const config: DebugTestConfig = {
    id: "debug-default",
    name: "常用观众与内容",
    audienceMode: "counts",
    viewerCount: 100,
    groups,
    nicknameTemplate: "{随机昵称}_{随机数字:4}",
    nicknameWords: ["听雨的小猫", "路过的海风", "晚睡的橘子", "追光的星星"],
    viewerReuse: "same",
    events: [chat, song, gift, blind, sc, signup],
  };
  const mixed = {
    ...createDebugStep("混合发送"),
    id: "debug-mix",
    events: [chat, song, sc].map((e, i) => ({
      id: "mix-row-" + i,
      eventId: e.id,
      count: [10, 2, 1][i],
      weight: [40, 20, 10][i],
    })),
  };
  const daily: DebugSendingPreset = {
    id: "debug-daily",
    configId: config.id,
    name: "日常混合",
    steps: [mixed],
    repeats: 1,
    requirements: [],
  };
  daily.requirements = collectDebugRequirements(config, daily);
  const warmup = {
    ...createDebugStep("聊天暖场"),
    id: "debug-warmup",
    events: [
      { id: "warm-chat", eventId: chat.id, count: 10, weight: 60 },
      { id: "warm-song", eventId: song.id, count: 2, weight: 40 },
    ],
  };
  const waiting = {
    ...createDebugStep("等待工具处理"),
    id: "debug-wait",
    kind: "wait" as const,
  };
  const joining = {
    ...createDebugStep("同一批观众报名"),
    id: "debug-joining",
    events: [{ id: "join-chat", eventId: signup.id, count: 2, weight: 100 }],
    overrideViewers: true,
    viewerSourceStepId: warmup.id,
    viewerCount: 1,
  };
  const flow: DebugSendingPreset = {
    id: "debug-flow",
    configId: config.id,
    name: "分步发送",
    steps: [warmup, waiting, joining],
    repeats: 1,
    requirements: [],
  };
  flow.requirements = collectDebugRequirements(config, flow);
  return {
    configs: [config],
    presets: [daily, flow],
    selectedConfigId: config.id,
    selectedPresetId: daily.id,
  };
}
function readScope<T>(
  key: string,
  defaults: { items: T[]; selectedId: string },
  storage: DebugStorage,
): { items: T[]; selectedId: string } {
  const action = key === CONFIG_KEY ? 'config-read' : 'preset-read';
  try {
  const raw = storage.getItem(key);
  if (raw === null) { recordOperation('debug', action, 'default', { count: defaults.items.length }); return structuredClone(defaults); }
  const value = JSON.parse(raw);
  if (
    !value ||
    !Array.isArray(value.items) ||
    typeof value.selectedId !== "string"
  )
    throw new Error("Invalid debug settings");
  recordOperation('debug', action, 'success', { count: value.items.length });
  return value;
  } catch (error) {
    recordOperation('debug', action, 'failure', { errorClass: 'config-read' });
    throw error;
  }
}
export function loadDebugLibrary(
  storage: DebugStorage = localStorage,
): DebugLibrary {
  const defaults = createDefaultDebugLibrary(),
    configs = readScope(
      CONFIG_KEY,
      { items: defaults.configs, selectedId: defaults.selectedConfigId },
      storage,
    ),
    presets = readScope(
      PRESET_KEY,
      { items: defaults.presets, selectedId: defaults.selectedPresetId },
      storage,
    );
  let changed = false;
  presets.items = presets.items.map((preset) => {
    let next = preset;
    if (
      !next.configId ||
      resolveDebugPresetConfigId(next, configs.items, configs.selectedId) !==
        next.configId
    ) {
      next = {
        ...next,
        configId: resolveDebugPresetConfigId(
          next,
          configs.items,
          configs.selectedId,
        ),
      };
      changed = true;
    }
    const index = configs.items.findIndex((c) => c.id === next.configId);
    if (index >= 0) {
      const result = materializeDebugPresetOverrides(
        configs.items[index],
        next,
      );
      configs.items[index] = result.config;
      next = result.preset;
      changed ||= result.changed;
    }
    return next;
  });
  for (const config of configs.items) {
    for (const event of config.events) {
      const data = completeDebugEventData(event.type, event.data);
      if (data !== event.data) {
        event.data = data;
        changed = true;
      }

      if (
        event.type === "guard" &&
        JSON.stringify(event.data.guardPrices) ===
          JSON.stringify([19998, 1998, 198])
      ) {
        event.data.guardPrices = [198, 1998, 19998];
        changed = true;
      }

      if (event.type === "audit") {
        event.type =
          event.data.auditType === "content" ? "contentAudit" : "coverAudit";
        for (const p of presets.items.filter((p) => p.configId === config.id))
          p.requirements = p.requirements.map((r) =>
            r.eventId === event.id ? { ...r, type: event.type } : r,
          );
        changed = true;
      }
      if (
        !["gift", "freeGift", "blindGift"].includes(event.type) ||
        !event.data.giftNature
      )
        continue;
      const type =
        event.data.giftNature === "blind"
          ? "blindGift"
          : event.data.giftNature === "free"
            ? "freeGift"
            : "gift";
      if (event.type === type) continue;
      const previousType = event.type;
      event.type = type;
      for (const preset of presets.items.filter(
        (p) => p.configId === config.id,
      ))
        preset.requirements = preset.requirements.map((r) =>
          r.eventId === event.id && r.type === previousType
            ? { ...r, type }
            : r,
        );
      changed = true;
    }
  }
  if (changed) {
    storage.setItem(CONFIG_KEY, JSON.stringify(configs));
    storage.setItem(PRESET_KEY, JSON.stringify(presets));
  }
  return {
    configs: configs.items,
    presets: presets.items,
    selectedConfigId: configs.selectedId,
    selectedPresetId: presets.selectedId,
  };
}
export function saveDebugConfig(
  config: DebugTestConfig,
  storage: DebugStorage = localStorage,
): void {
  const current = loadDebugLibrary(storage),
    items = current.configs.some((c) => c.id === config.id)
      ? current.configs.map((c) => (c.id === config.id ? config : c))
      : [...current.configs, config];
  const previous = current.configs.find((c) => c.id === config.id);
  const removed =
    previous?.events
      .filter((e) => !config.events.some((next) => next.id === e.id))
      .map((e) => e.id) ?? [];
  if (previous && removed.length) {
    storage.setItem(
      PRESET_KEY,
      JSON.stringify({
        items: current.presets.map((preset) =>
          preset.configId === config.id
            ? removeDebugEventReferences(previous, preset, removed)
            : preset,
        ),
        selectedId: current.selectedPresetId,
      }),
    );
  }
  try {
    storage.setItem(CONFIG_KEY, JSON.stringify({ items, selectedId: config.id }));
    recordOperation('debug', 'config-save', 'success', { count: config.events.length });
  } catch (error) {
    recordOperation('debug', 'config-save', 'failure', { errorClass: 'storage-write' });
    throw error;
  }
}

export function removeDebugEventReferences(
  config: DebugTestConfig,
  preset: DebugSendingPreset,
  removedIds: string[],
): DebugSendingPreset {
  const removed = new Set(removedIds);
  const requiredTypes: Record<string, string[]> = {
    scDelete: ["sc"],
    lotteryAward: ["lotteryStart"],
    pocketAward: ["pocketStart"],
    reply: ["chat", "reply", "mixedText", "emoticon"],
    recall: ["chat", "reply", "mixedText", "emoticon"],
    honor: ["guard"],
  };
  const originalEvents = new Set(
    preset.steps.flatMap((step) => step.events.map((row) => row.eventId)),
  );
  while (true) {
    const steps: DebugSendingPreset["steps"] = [];
    const removedSteps = new Set<string>(),
      changedSteps = new Set<string>();
    for (const step of preset.steps) {
      if (step.kind === "wait") {
        steps.push(step);
        continue;
      }
      if (
        step.overrideViewers &&
        removedSteps.has(step.viewerSourceStepId ?? "")
      ) {
        removedSteps.add(step.id);
        continue;
      }
      const events = step.events.filter((row) => {
        const event = config.events.find((e) => e.id === row.eventId);
        if (
          removed.has(row.eventId) ||
          removed.has(event?.data.sourceEventId ?? "")
        )
          return false;
        if (
          removedSteps.has(row.sourceStepId ?? "") ||
          removedSteps.has(row.participantStepId ?? "")
        )
          return false;
        const source = steps.find((s) => s.id === row.sourceStepId);
        const types = requiredTypes[event?.type ?? ""];
        return (
          !source ||
          !types ||
          !changedSteps.has(source.id) ||
          source.events.some((r) =>
            types.includes(
              config.events.find((e) => e.id === r.eventId)?.type ?? "",
            ),
          )
        );
      });
      if (events.length !== step.events.length) changedSteps.add(step.id);
      if (events.length) steps.push({ ...step, events });
      else if (step.events.length) removedSteps.add(step.id);
      else steps.push(step);
    }
    const used = new Set(
      steps.flatMap((step) => step.events.map((row) => row.eventId)),
    );
    const missing = [...originalEvents].filter(
      (id) => !used.has(id) && !removed.has(id),
    );
    if (missing.length) {
      missing.forEach((id) => removed.add(id));
      continue;
    }
    return {
      ...preset,
      steps,
      requirements: preset.requirements.filter((r) => used.has(r.eventId)),
    };
  }
}
export function saveDebugPreset(
  preset: DebugSendingPreset,
  storage: DebugStorage = localStorage,
): void {
  const current = loadDebugLibrary(storage),
    items = current.presets.some((p) => p.id === preset.id)
      ? current.presets.map((p) => (p.id === preset.id ? preset : p))
      : [...current.presets, preset];
  try {
    storage.setItem(PRESET_KEY, JSON.stringify({ items, selectedId: preset.id }));
    recordOperation('debug', 'preset-save', 'success', { count: preset.steps.length });
  } catch (error) {
    recordOperation('debug', 'preset-save', 'failure', { errorClass: 'storage-write' });
    throw error;
  }
}
export function selectDebugLibrary(
  configId: string,
  presetId: string,
  storage: DebugStorage = localStorage,
): void {
  const current = loadDebugLibrary(storage);
  if (
    !current.configs.some((c) => c.id === configId) ||
    !current.presets.some((p) => p.id === presetId)
  )
    throw new Error("Debug selection does not exist");
  storage.setItem(
    CONFIG_KEY,
    JSON.stringify({ items: current.configs, selectedId: configId }),
  );
  storage.setItem(
    PRESET_KEY,
    JSON.stringify({ items: current.presets, selectedId: presetId }),
  );
}
export function collectDebugRequirements(
  config: DebugTestConfig,
  preset: DebugSendingPreset,
): DebugRequirement[] {
  return [
    ...new Set(preset.steps.flatMap((s) => s.events.map((e) => e.eventId))),
  ].flatMap((id) => {
    const event = config.events.find((e) => e.id === id),
      previous = preset.requirements.find((r) => r.eventId === id);
    return previous && (!event || previous.type !== event.type)
      ? [previous]
      : event
        ? [{ eventId: id, name: event.name, type: event.type }]
        : previous
          ? [previous]
          : [];
  });
}
export function debugMissingRequirements(
  config: DebugTestConfig,
  preset: DebugSendingPreset,
): DebugRequirement[] {
  const used = new Set(
    preset.steps.flatMap((s) => s.events.map((e) => e.eventId)),
  );
  return preset.requirements.filter(
    (r) =>
      used.has(r.eventId) &&
      !config.events.some((e) => e.id === r.eventId && e.type === r.type),
  );
}
export function rebindDebugPreset(
  preset: DebugSendingPreset,
  oldEventId: string,
  newEventId: string,
): DebugSendingPreset {
  return {
    ...preset,
    steps: preset.steps.map((s) => ({
      ...s,
      events: s.events.map((e) =>
        e.eventId === oldEventId ? { ...e, eventId: newEventId } : e,
      ),
    })),
    requirements: preset.requirements.map((r) =>
      r.eventId === oldEventId ? { ...r, eventId: newEventId } : r,
    ),
  };
}

export function resolveDebugPresetConfigId(
  preset: DebugSendingPreset,
  configs: DebugTestConfig[],
  fallbackId: string,
): string {
  const matches = (c: DebugTestConfig) =>
    preset.steps.every((s) =>
      s.events.every((r) =>
        c.events.some(
          (e) =>
            e.id === r.eventId &&
            (!preset.requirements.find((x) => x.eventId === r.eventId) ||
              preset.requirements.find((x) => x.eventId === r.eventId)!.type ===
                e.type),
        ),
      ),
    );
  const explicit = configs.find((c) => c.id === preset.configId);
  if (preset.configId && !explicit) return preset.configId;
  if (
    explicit &&
    (matches(explicit) ||
      preset.steps.some((s) =>
        s.events.some((r) => explicit.events.some((e) => e.id === r.eventId)),
      ))
  )
    return explicit.id;
  const exact = configs.filter(matches);
  if (preset.configId && exact.length !== 1) return preset.configId;
  return (
    configs.find((c) => c.id === fallbackId && matches(c))?.id ??
    configs.find(matches)?.id ??
    fallbackId
  );
}
export function materializeDebugPresetOverrides(
  config: DebugTestConfig,
  preset: DebugSendingPreset,
): { config: DebugTestConfig; preset: DebugSendingPreset; changed: boolean } {
  let changed = false;
  const events = [...config.events];
  const steps = preset.steps.map((step) => ({
    ...step,
    events: step.events.map((row) => {
      if (!row.overrides) return row;
      const base = events.find((e) => e.id === row.eventId);
      if (Object.keys(row.overrides).length && !base) return row;
      const { overrides, ...next } = row;
      changed = true;
      if (Object.keys(overrides).length && base) {
        const stem = `${base.name} · ${step.name}`;
        let name = stem,
          suffix = 2;
        while (events.some((event) => event.name === name))
          name = `${stem} ${suffix++}`;
        const event = {
          ...structuredClone(base),
          id: newDebugId(),
          name,
          data: {
            ...structuredClone(base.data),
            ...structuredClone(overrides),
          },
        };
        events.push(event);
        next.eventId = event.id;
      }
      return next;
    }),
  }));
  if (!changed) return { config, preset, changed };
  const nextConfig = { ...config, events },
    nextPreset = { ...preset, steps };
  nextPreset.requirements = collectDebugRequirements(nextConfig, nextPreset);
  return { config: nextConfig, preset: nextPreset, changed };
}
export function renameDebugConfig(
  id: string,
  name: string,
  storage: DebugStorage = localStorage,
): void {
  const current = loadDebugLibrary(storage);
  if (!current.configs.some((c) => c.id === id))
    throw new Error("Debug configuration does not exist");
  storage.setItem(
    CONFIG_KEY,
    JSON.stringify({
      items: current.configs.map((c) => (c.id === id ? { ...c, name } : c)),
      selectedId: current.selectedConfigId,
    }),
  );
}
export function renameDebugPreset(
  id: string,
  name: string,
  storage: DebugStorage = localStorage,
): void {
  const current = loadDebugLibrary(storage);
  if (!current.presets.some((p) => p.id === id))
    throw new Error("Debug preset does not exist");
  storage.setItem(
    PRESET_KEY,
    JSON.stringify({
      items: current.presets.map((p) => (p.id === id ? { ...p, name } : p)),
      selectedId: current.selectedPresetId,
    }),
  );
}
export function removeDebugPreset(
  id: string,
  storage: DebugStorage = localStorage,
): void {
  const current = loadDebugLibrary(storage),
    items = current.presets.filter((p) => p.id !== id);
  storage.setItem(
    PRESET_KEY,
    JSON.stringify({
      items,
      selectedId:
        current.selectedPresetId === id
          ? (items[0]?.id ?? "")
          : current.selectedPresetId,
    }),
  );
}
export function removeDebugConfig(
  id: string,
  replacementId?: string,
  storage: DebugStorage = localStorage,
): void {
  const current = loadDebugLibrary(storage),
    referenced = current.presets.some((p) => p.configId === id);
  if (
    referenced &&
    (!replacementId ||
      replacementId === id ||
      !current.configs.some((c) => c.id === replacementId))
  )
    throw new Error("Debug configuration is referenced by sending presets");
  const items = current.configs.filter((c) => c.id !== id);
  if (referenced)
    storage.setItem(
      PRESET_KEY,
      JSON.stringify({
        items: current.presets.map((p) =>
          p.configId === id ? { ...p, configId: replacementId } : p,
        ),
        selectedId: current.selectedPresetId,
      }),
    );
  storage.setItem(
    CONFIG_KEY,
    JSON.stringify({
      items,
      selectedId:
        current.selectedConfigId === id
          ? (replacementId ?? items[0]?.id ?? "")
          : current.selectedConfigId,
    }),
  );
}
