import { getOriginalSamples, laplacePreviewTypes, originalSimulationCandidates } from "../compat/laplace/renderer/samples.ts";
import type { LaplaceEvent } from "../compat/laplace/types.ts";
import type { DanmakuEvent } from "../protocol/types.ts";
import { nextSourcePreviewRecord, sourcePreviewCandidates, type SourcePreviewRecord, type SourcePreviewRepetition } from "./sourcePreviewGeneration.ts";
import { admitsStylePreviewEvent, projectSourcePreviewFact, scopeStylePreviewSample, type StylePreviewPolicySettings } from "./stylePreviewPolicy.ts";

type Source = "laplace" | "blivechat" | "blivechat-open";

function blcSample(record: SourcePreviewRecord, source: Exclude<Source, "laplace">): DanmakuEvent {
  const event = projectSourcePreviewFact(record, source);
  const p = record.payload;
  event.text = p.content;
  Object.assign(event.user!, { avatar: p.avatarUrl, isAnchor: p.authorType === 3, isAdmin: p.authorType === 2, userLevel: p.authorLevel });
  if (p.emoticon) event.emoticon = { url: p.emoticon, width: 100, height: 100 };
  for (const part of p.contentParts ?? []) {
    if (part.url && part.text) (event.emotes ??= {})[part.text] = { url: part.url, width: part.width, height: part.height };
  }
  if (event.gift) event.gift.icon = p.giftIconUrl;
  return event;
}

export function compatibleRandomSamples(source: Source, motion: "static" | "design" | "dynamic", policy: StylePreviewPolicySettings, displayAll: boolean) {
  const options = { target: "obs" as const, displayAll, policy };
  const scope = (event: DanmakuEvent) => scopeStylePreviewSample(event, policy.targetRoomId);
  if (source === "laplace") {
    const samples = motion === "dynamic" ? originalSimulationCandidates(new Set(laplacePreviewTypes)) : getOriginalSamples(motion);
    const events = samples.map((sample, index): DanmakuEvent => ({
      ...scope(projectSourcePreviewFact(sample, source)), id: String(sample.id ?? index),
      laplace: { sourceCommand: "", sourceMode: "direct", platform: "bilibili", timestampUnit: "milliseconds", timestampFallback: false, event: sample as LaplaceEvent },
    })).filter(event => admitsStylePreviewEvent(event, policy, { ...options, mode: motion === "dynamic" ? "simulation" : motion, now: Date.now() }));
    return { events, next(sequence: number, session: string) {
      const sample = events[Math.floor(Math.random() * events.length)];
      if (!sample) return null;
      const id = `preview:${session}:${sequence}`, ts = Date.now();
      return { ...sample, id, ts, laplace: { ...sample.laplace!, event: { ...sample.laplace!.event!, id, timestamp: ts, timestampNormalized: ts } } };
    }};
  }
  const candidates = sourcePreviewCandidates(source, options);
  const repetitions: SourcePreviewRepetition[] = [];
  const project = (record: SourcePreviewRecord) => scope(blcSample(record, source));
  return { events: candidates.map(project), next(sequence: number, session: string) {
    const record = nextSourcePreviewRecord({ candidates, repetitions, sequence, session, now: Date.now, random: Math.random });
    if (!record) repetitions.length = 0;
    return record && project(record);
  }};
}
