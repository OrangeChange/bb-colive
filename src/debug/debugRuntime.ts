import type { DanmakuEvent, DanmakuUser } from "../protocol/types.ts";
import { MsgType } from "../protocol/eventTypeCodes.ts";
import { recordOperation } from '../diagnostics/operationDiagnostics.ts';
import type {
  DebugTestConfig,
  DebugSendingPreset,
  DebugRuntimeState,
  DebugStepEvent,
  DebugIssue,
  DebugStateUpdate,
} from "./debugModel.ts";
import { createDebugEventFactory, weighted } from "./debugEventFactory.ts";
import { debugEventDefaults, getDebugStepEndMode } from "./debugModel.ts";
import { debugGuardChoices } from "./debugGuardRules.ts";
import {
  debugIssue,
  validateDebugEvent,
  validateDebugRun,
  debugNeedsViewer,
} from "./debugRunValidation.ts";
export function createDebugRuntime(
  clock = {
    set: (fn: () => void, ms: number) =>
      setTimeout(fn, ms) as unknown as number,
    clear: (id: number) => clearTimeout(id),
  },
  deps = { now: Date.now, random: Math.random },
) {
  let state: DebugRuntimeState = {
    connected: false,
    running: false,
    status: "idle",
    sent: 0,
    eventCount: 0,
    total: 0,
    round: 0,
    rounds: 0,
    configName: "",
    presetName: "",
    records: [],
  };
  let generation = 0,
    deliveryGeneration = 0,
    pausedAt = 0,
    stepDeadline = 0,
    timer: number | undefined,
    due = 0,
    remaining = 0,
    pending: (() => void) | undefined,
    config: DebugTestConfig,
    preset: DebugSendingPreset,
    stepIndex = 0,
    stepSent = 0,
    queue: DebugStepEvent[] = [],
    actors: DanmakuUser[] = [],
    usedBatchActors: DanmakuUser[] = [],
    pool: ReturnType<ReturnType<typeof createDebugEventFactory>["viewers"]> =
      [],
    factory = createDebugEventFactory(deps.now, deps.random),
    lastConfigId = "",
    lastAudience:
      | Pick<
          DebugTestConfig,
          | "audienceMode"
          | "viewerCount"
          | "groups"
          | "nicknameTemplate"
          | "nicknameWords"
          | "anchorGroupId"
        >
      | undefined;
  const observers = new Set<() => void>(),
    listeners = new Set<(e: DanmakuEvent) => void>(),
    updateListeners = new Set<(u: DebugStateUpdate) => void>(),
    exits = new Set<() => void>();
  const update = (patch: Partial<DebugRuntimeState>) => {
    if (patch.status !== undefined && patch.status !== state.status || patch.connected !== undefined && patch.connected !== state.connected) {
      recordOperation('debug', 'state', patch.status ?? (patch.connected ? 'connected' : 'disconnected'), { source: 'simulated', sent: patch.sent ?? state.sent, actual: patch.eventCount ?? state.eventCount, planned: patch.total ?? state.total, connected: patch.connected ?? state.connected, pending: timer === undefined ? 0 : 1 });
    }
    state = { ...state, ...patch };
    observers.forEach((fn) => fn());
  };
  const cancel = () => {
    generation++;
    if (timer !== undefined) clock.clear(timer);
    timer = undefined;
  };
  const schedule = (fn: () => void, ms: number) => {
    pending = fn;
    remaining = Math.max(0, ms);
    due = deps.now() + remaining;
    const token = generation;
    timer = clock.set(() => {
      timer = undefined;
      if (token !== generation || !state.running || !state.connected) return;
      pending = undefined;
      fn();
    }, remaining);
  };
  const block = (issue: DebugIssue) => {
    cancel();
    update({ status: "blocked", running: false, issue });
  };
  const ensurePool = (c: DebugTestConfig, reset = false) => {
    const audience = {
      audienceMode: c.audienceMode,
      viewerCount: c.viewerCount,
      groups: c.groups,
      nicknameTemplate: c.nicknameTemplate,
      nicknameWords: c.nicknameWords,
      anchorGroupId: c.anchorGroupId,
    };
    const changed =
      !lastAudience ||
      audience.audienceMode !== lastAudience.audienceMode ||
      audience.viewerCount !== lastAudience.viewerCount ||
      audience.nicknameTemplate !== lastAudience.nicknameTemplate ||
      audience.anchorGroupId !== lastAudience.anchorGroupId ||
      JSON.stringify(audience.nicknameWords) !==
        JSON.stringify(lastAudience.nicknameWords) ||
      JSON.stringify(audience.groups) !== JSON.stringify(lastAudience.groups);
    if (reset || lastConfigId !== c.id || changed || !pool.length) {
      pool = factory.viewers(c);
      lastConfigId = c.id;
      lastAudience = structuredClone(audience);
    }
  };
  const eligible = (groupId: string, source?: string) => {
    const ids = source
      ? new Set(
          state.records
            .filter((r) => r.round === state.round && r.stepId === source)
            .flatMap((r) => (r.user ? [r.user.uid] : [])),
        )
      : undefined;
    return pool
      .filter(
        (x) =>
          (!groupId ||
            groupId === "all" ||
            x.groupId === groupId ||
            (groupId === "guards" && x.user.guardLevel > 0)) &&
          (!ids || ids.has(x.user.uid)),
      )
      .map((x) => x.user);
  };
  function emit(
    configEvent: DebugTestConfig["events"][number],
    row: DebugStepEvent,
    stepId: string,
    user: DanmakuUser | undefined,
    after: () => void,
  ) {
    const data = {
      ...debugEventDefaults(configEvent.type),
      ...configEvent.data,
      ...row.overrides,
    };
    if (
      (configEvent.type === "honor" && data.honorLinked !== false) ||
      configEvent.type === "guard"
    ) {
      const count = [...state.records]
        .reverse()
        .flatMap((r) => [
          ...(r.updates ?? []).flatMap((u) =>
            u.kind === "room" &&
            u.state.roomGuardProfile?.guardCount !== undefined
              ? [u.state.roomGuardProfile.guardCount]
              : [],
          ),
          ...r.events.flatMap((e) =>
            e.guard?.roomGuardCount !== undefined
              ? [e.guard.roomGuardCount]
              : [],
          ),
        ])[0];
      if (count !== undefined) data.roomGuardCount = count;
    }
    const audience = (
      configEvent.type === "reply"
        ? eligible(data.replyGroupId ?? "all")
        : data.targetGroupId
          ? eligible(data.targetGroupId)
          : pool.map((x) => x.user)
    )
      .filter((u) =>
        configEvent.type === "adminRemove"
          ? u.isAdmin
          : configEvent.type === "adminAdd"
            ? !u.isAdmin
            : true,
      )
      .map((x) => structuredClone(x));
    const actor = user
      ? (audience.find((x) => x.uid === user.uid) ?? structuredClone(user))
      : undefined;
    const result = factory.create(
      configEvent,
      data,
      actor,
      state.records,
      row.sourceStepId,
      row.participantStepId,
      audience,
      state.round,
    );
    if (
      configEvent.type === "guard" &&
      data.purchaseEffectIds &&
      (data.guardEffectMode ?? (data.guardEffect ? "manual" : "auto")) !==
        "none" &&
      !result.events[0]?.guard?.effect
    ) {
      block({
        key: "debugPanel.purchaseEffectUnavailable",
        stepId,
        eventId: configEvent.id,
      });
      return;
    }
    const resolvedIssues = validateDebugEvent({
      ...configEvent,
      data: result.data,
    });
    if (resolvedIssues.length) {
      block({ ...resolvedIssues[0], stepId, eventId: configEvent.id });
      return;
    }
    if (
      ["block", "adminAdd", "adminRemove", "adminList"].includes(
        configEvent.type,
      ) &&
      (result.data.targetCount ?? 1) > audience.length
    ) {
      block({
        ...debugIssue("viewersInsufficient", {
          needed: result.data.targetCount ?? 1,
          available: audience.length,
        }),
        stepId,
        eventId: configEvent.id,
      });
      return;
    }
    if (
      [
        "recall",
        "scDelete",
        "lotteryAward",
        "pocketAward",
        "lotteryEnd",
      ].includes(configEvent.type) &&
      !result.sourceIds.length
    ) {
      block({ ...debugIssue("sourceEmpty"), stepId, eventId: configEvent.id });
      return;
    }
    if (
      (configEvent.type === "lotteryAward" ||
        configEvent.type === "pocketAward") &&
      (result.events[0]?.lottery?.winners?.length ?? 0) <
        (result.data.partialWinners
          ? Math.min(
              result.events[0]?.lottery?.awardNum ?? 0,
              result.data.receivedCount ??
                result.events[0]?.lottery?.awardNum ??
                0,
            )
          : (result.events[0]?.lottery?.awardNum ?? 0))
    ) {
      block({
        ...debugIssue("participantsEmpty"),
        stepId,
        eventId: configEvent.id,
      });
      return;
    }
    if (
      configEvent.type === "pocketAward" &&
      (result.events[0]?.lottery?.awardNum ?? 0) >
        (result.events[0]?.lottery?.awards ?? []).reduce(
          (n, a) => n + a.count,
          0,
        )
    ) {
      block({
        ...debugIssue("prizesInsufficient"),
        stepId,
        eventId: configEvent.id,
      });
      return;
    }
    if (
      (configEvent.type === "reply" &&
        (row.sourceStepId || result.data.sourceEventId) &&
        !result.sourceIds.length) ||
      (configEvent.type === "honor" &&
        (row.sourceStepId || result.data.sourceEventId) &&
        !result.sourceIds.length)
    ) {
      block({ ...debugIssue("sourceEmpty"), stepId, eventId: configEvent.id });
      return;
    }
    if (
      configEvent.type === "liveEnd" &&
      (row.sourceStepId || result.data.sourceEventId) &&
      !result.sourceIds.length
    ) {
      block({ ...debugIssue("sourceEmpty"), stepId, eventId: configEvent.id });
      return;
    }
    for (const item of [...audience, ...(actor ? [actor] : [])]) {
      const target = pool.find((x) => x.user.uid === item.uid);
      if (target) Object.assign(target.user, item);
    }
    const record = {
      id: crypto.randomUUID(),
      stepId,
      eventId: configEvent.id,
      eventName: configEvent.name,
      type: configEvent.type,
      round: state.round,
      user: result.events[0]?.user
        ? structuredClone(result.events[0].user)
        : undefined,
      events: [] as DanmakuEvent[],
      sourceIds: result.sourceIds,
      data: structuredClone(result.data),
      updates: result.updates,
    };
    update({ records: [...state.records, record] });
    for (const u of result.updates ?? []) {
      if (u.kind === "room" && u.state.roomGuardProfile)
        for (const entry of pool) {
          if (entry.user.guardLevel) {
            entry.user.guardMilestone = u.state.roomGuardProfile.milestone;
            entry.user.guardIconSet = u.state.roomGuardProfile.iconSet;
          }
        }
      for (const fn of updateListeners) fn(u);
    }
    if (!result.events.length) {
      update({ sent: state.sent + 1 });
      after();
      return;
    }
    let ix = 0;
    const token = deliveryGeneration;
    const next = () => {
      if (token !== deliveryGeneration || !state.connected) return;
      const original = result.events[ix++];
      const event = {
        ...original,
        ts: original.msgType === MsgType.LiveStart ? original.ts : deps.now(),
      };
      record.events.push(structuredClone(event));
      recordOperation('debug', 'generate', 'success', { eventId: String(event.id), msgType: event.msgType, source: 'simulated', generation: token }, { text: event.text });
      update({ eventCount: state.eventCount + 1, records: [...state.records] });
      for (const fn of listeners) {
        fn(event);
        if (token !== deliveryGeneration || !state.connected) return;
      }
      if (token !== deliveryGeneration || !state.connected) return;
      if (ix < result.events.length) schedule(next, result.gap);
      else {
        update({ sent: state.sent + 1 });
        after();
      }
    };
    next();
  }
  function shuffle<T>(items: T[]) {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(deps.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function prepare() {
    const s = preset.steps[stepIndex];
    if (!s) {
      if (state.round < preset.repeats) {
        update({ round: state.round + 1 });
        stepIndex = 0;
        if (config.viewerReuse === "new") ensurePool(config, true);
        prepare();
      } else {
        cancel();
        update({ status: "completed", running: false, stepId: undefined });
      }
      return;
    }
    update({ stepId: s.id });
    stepSent = 0;
    stepDeadline = deps.now() + s.minutes * 60000;
    usedBatchActors = [];
    if (s.kind === "wait") {
      schedule(() => {
        stepIndex++;
        prepare();
      }, s.waitSeconds * 1000);
      return;
    }
    actors = s.overrideViewers
      ? eligible(s.viewerGroupId, s.viewerSourceStepId)
      : eligible("all");
    if (
      s.overrideViewers &&
      s.events.some((row) =>
        debugNeedsViewer(config.events.find((e) => e.id === row.eventId)!.type),
      )
    ) {
      if (actors.length < s.viewerCount) {
        block({
          ...debugIssue("viewersInsufficient", {
            needed: s.viewerCount,
            available: actors.length,
          }),
          stepId: s.id,
        });
        return;
      }
      actors = shuffle(actors).slice(0, s.viewerCount);
    }
    queue = s.events.flatMap((row) =>
      Array.from({ length: Math.max(0, row.count) }, () => row),
    );
    if (s.mode === "mixed") queue = shuffle(queue);
    runStep();
  }
  function runStep() {
    const s = preset.steps[stepIndex];
    if (
      getDebugStepEndMode(s) === "duration"
        ? deps.now() >= stepDeadline
        : !queue.length
    ) {
      stepIndex++;
      prepare();
      return;
    }
    if (
      getDebugStepEndMode(s) === "duration" &&
      s.mode === "ordered" &&
      !queue.length
    )
      queue = s.events.flatMap((row) =>
        Array.from({ length: Math.max(0, row.count) }, () => row),
      );
    const row =
      getDebugStepEndMode(s) === "duration" && s.mode !== "ordered"
        ? weighted(s.events, (x) => x.weight, deps.random)
        : queue.shift();
    if (!row) {
      block({ ...debugIssue("eventsRequired"), stepId: s.id });
      return;
    }
    const e = config.events.find((x) => x.id === row.eventId)!;
    let available = eligible(s.overrideViewers ? "all" : e.viewerGroupId);
    if (
      row.sourceStepId &&
      ["guard", "adminAdd", "adminRemove"].includes(e.type)
    )
      available = available.filter((u) =>
        state.records.some(
          (r) =>
            r.round === state.round &&
            r.stepId === row.sourceStepId &&
            r.user?.uid === u.uid,
        ),
      );
    if (s.overrideViewers)
      available = available.filter((u) => actors.some((a) => a.uid === u.uid));
    const data = { ...e.data, ...row.overrides };
    if (e.type === "adminRemove")
      available = available.filter((u) => u.isAdmin);
    if (e.type === "adminAdd") available = available.filter((u) => !u.isAdmin);
    if (e.type === "guard" && data.previousGuardLevel !== undefined)
      available = available.filter(
        (u) => u.guardLevel === data.previousGuardLevel,
      );
    if (e.type === "guard" && data.guardCoherent)
      available = available.filter(
        (u) => debugGuardChoices(data, u).length > 0,
      );
    if (data.targetGroupId && data.targetGroupId !== "all")
      available = available.filter((u) =>
        eligible(data.targetGroupId!).some((a) => a.uid === u.uid),
      );
    if (s.partition) {
      if (stepSent % s.batchSize === 0) usedBatchActors = [];
      if (s.uniquePerBatch)
        available = available.filter(
          (u) => !usedBatchActors.some((a) => a.uid === u.uid),
        );
    }
    if (!available.length && debugNeedsViewer(e.type)) {
      block({
        ...debugIssue("viewersInsufficient", { needed: 1, available: 0 }),
        stepId: s.id,
        eventId: e.id,
      });
      return;
    }
    const user = !debugNeedsViewer(e.type)
      ? undefined
      : available[
          s.overrideViewers
            ? stepSent % available.length
            : Math.floor(deps.random() * available.length)
        ];
    if (s.partition && s.uniquePerBatch && user) usedBatchActors.push(user);
    emit(e, row, s.id, user, () => {
      if (!state.running) return;
      stepSent++;
      const gap =
        s.partition && stepSent % s.batchSize === 0
          ? s.batchGap * 1000
          : s.gapMode === "random"
            ? s.randomMin + deps.random() * (s.randomMax - s.randomMin)
            : s.interval;
      if (getDebugStepEndMode(s) !== "duration" && !queue.length) {
        stepIndex++;
        prepare();
      } else
        schedule(
          runStep,
          getDebugStepEndMode(s) === "duration"
            ? Math.min(gap, Math.max(0, stepDeadline - deps.now()))
            : gap,
        );
    });
  }
  const pause = () => {
    if (!state.running) return;
    pausedAt = deps.now();
    remaining = timer === undefined ? 0 : Math.max(0, due - deps.now());
    cancel();
    update({ running: false, status: "paused" });
  };
  const end = () => {
    deliveryGeneration++;
    cancel();
    pending = undefined;
    update({ running: false, status: "ended" });
  };
  return {
    getSnapshot: () => state,
    getAudience: () => pool.map((x) => x.user),
    subscribe: (fn: () => void) => {
      observers.add(fn);
      return () => observers.delete(fn);
    },
    subscribeEvents: (fn: (e: DanmakuEvent) => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    subscribeUpdates: (fn: (u: DebugStateUpdate) => void) => {
      updateListeners.add(fn);
      return () => updateListeners.delete(fn);
    },
    onExit: (fn: () => void) => {
      exits.add(fn);
      return () => exits.delete(fn);
    },
    setResourceRoom(resourceRoomId: number) {
      if (!state.connected || state.running || state.status === "paused")
        return;
      update({ resourceRoomId });
    },
    enter(resourceRoomId?: number) {
      deliveryGeneration++;
      cancel();
      factory = createDebugEventFactory(deps.now, deps.random);
      pool = [];
      update({
        connected: true,
        resourceRoomId,
        running: false,
        status: "idle",
        sent: 0,
        eventCount: 0,
        records: [],
        issue: undefined,
        round: 0,
        rounds: 0,
        configName: "",
        presetName: "",
        stepId: undefined,
        total: 0,
      });
    },
    exit() {
      if (!state.connected) return;
      end();
      update({ connected: false });
      exits.forEach((fn) => fn());
    },
    pause,
    resume() {
      if (state.status !== "paused") return;
      if (state.status === "paused") stepDeadline += deps.now() - pausedAt;
      update({ status: "running", running: true, issue: undefined });
      if (pending) schedule(pending, remaining);
      else runStep();
    },
    end,
    start(c: DebugTestConfig, p: DebugSendingPreset): DebugIssue[] {
      if (!state.connected) return [debugIssue("notConnected")];
      const issues = validateDebugRun(c, p);
      if (issues.length) return issues;
      deliveryGeneration++;
      cancel();
      config = structuredClone(c);
      preset = structuredClone(p);
      factory = createDebugEventFactory(deps.now, deps.random);
      ensurePool(config, true);
      stepIndex = 0;
      update({
        running: true,
        status: "running",
        sent: 0,
        eventCount: 0,
        records: [],
        issue: undefined,
        round: 1,
        rounds: p.repeats,
        configName: c.name,
        presetName: p.name,
        total: p.steps.some(
          (s) => s.kind === "send" && getDebugStepEndMode(s) === "duration",
        )
          ? null
          : p.steps.reduce(
              (n, s) =>
                n +
                (s.kind === "send"
                  ? s.events.reduce((a, e) => a + e.count, 0)
                  : 0),
              0,
            ) * p.repeats,
      });
      prepare();
      return [];
    },
    sendOne(c: DebugTestConfig, eventId: string): DebugIssue[] {
      if (!state.connected) return [debugIssue("notConnected")];
      if (state.running || state.status === "paused")
        return [debugIssue("alreadyRunning")];
      const e = c.events.find((x) => x.id === eventId);
      if (!e) return [debugIssue("eventMissing")];
      const issues = validateDebugEvent(e);
      if (issues.length) return issues;
      ensurePool(c);
      if (!debugNeedsViewer(e.type)) {
        const previousStatus = state.status;
        update({ running: true, status: "running", issue: undefined });
        emit(
          e,
          { id: eventId, eventId, count: 1, weight: 1 },
          "manual",
          undefined,
          () =>
            update({
              running: false,
              status: previousStatus === "blocked" ? "idle" : previousStatus,
            }),
        );
        return state.issue ? [state.issue] : [];
      }
      const data = { ...debugEventDefaults(e.type), ...e.data };
      let people = eligible(e.viewerGroupId);
      if (e.type === "adminRemove") people = people.filter((u) => u.isAdmin);
      if (e.type === "adminAdd") people = people.filter((u) => !u.isAdmin);
      if (e.type === "guard" && data.previousGuardLevel !== undefined)
        people = people.filter((u) => u.guardLevel === data.previousGuardLevel);
      if (e.type === "guard" && data.guardCoherent)
        people = people.filter((u) => debugGuardChoices(data, u).length > 0);
      if (data.targetGroupId && data.targetGroupId !== "all") {
        const targets = eligible(data.targetGroupId);
        people = people.filter((u) => targets.some((t) => t.uid === u.uid));
      }
      if (!people.length && debugNeedsViewer(e.type))
        return [debugIssue("viewersRequired")];
      const previousStatus = state.status,
        previousPending = pending,
        previousRemaining = remaining;
      update({ running: true, status: "running", issue: undefined });
      emit(
        e,
        { id: eventId, eventId, count: 1, weight: 1 },
        "manual",
        people[Math.floor(deps.random() * people.length)],
        () => {
          pending = previousPending;
          remaining = previousRemaining;
          update({
            running: false,
            status: previousStatus === "blocked" ? "idle" : previousStatus,
          });
        },
      );
      return state.status === "blocked" && state.issue ? [state.issue] : [];
    },
  };
}
export const debugRuntime = createDebugRuntime();
