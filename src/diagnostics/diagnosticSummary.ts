import type { DiagnosticRecordInput } from './diagnosticTypes.ts'

const eventOutcomes = new Set(['success', 'accepted', 'appended', 'updated', 'created', 'aggregated', 'delivered', 'ignored', 'discarded'])

export function highFrequencyApp(input: DiagnosticRecordInput) {
  if (input.level === 'warn' || input.level === 'error' || input.phase === 'summary' || input.data?.coverage) return false
  switch (input.subsystem) {
    case 'event': return input.level === 'debug' && (eventOutcomes.has(input.outcome) || input.outcome === 'filtered')
    case 'event-personalization': return input.action === 'thumbnail-cache' && ['invalidated', 'hit', 'miss'].includes(input.outcome)
    case 'feature': return input.action === 'archive-write' && ['queued', 'committed'].includes(input.outcome)
    case 'browser-output': return input.action === 'send' && input.outcome === 'sent'
    case 'playback': return input.action === 'filter' && input.outcome === 'skipped'
    default: return false
  }
}

export function repeatedEventFailure(input: DiagnosticRecordInput) {
  return (input.subsystem === 'event' || input.subsystem === 'browser-output' && input.action === 'send')
    && (input.outcome === 'failed' || input.outcome === 'failure')
}

export function highFrequencyRender(row: Record<string, unknown>) {
  return !row.featureId && !row.repetitions && ['new', 'update', 'remove'].includes(String(row.action))
    && row.imageStatus !== 'error' && !(Array.isArray(row.imgStates) && row.imgStates.includes('error'))
}

type Bucket = {
  first: string
  start: number
  end: number
  repetitions: number
  total: number
  timed: number
  max: number
  items: number
  sourceLength?: number
  visibleCount?: number
}

// 单次保留原来的脱敏记录；重复时仅留下共有维度和统计，不保留事件正文或逐条 ID。
export class DiagnosticSummary {
  private groups = new Map<string, Bucket>()
  private deadline = Infinity
  private reported = new Set<string>()

  // 首次异常立即写入，同一分钟内相同故障的后续次数另计。
  isRepeat(now: number, input: DiagnosticRecordInput) {
    const data = input.data
    const key = JSON.stringify([input.roomId, input.connectionId, input.windowLabel, input.subsystem,
      input.action, input.outcome, data?.cmd, data?.region, data?.errorClass, data?.reason, data?.type])
    if (this.reported.has(key)) return true
    this.reported.add(key)
    this.deadline = Math.min(this.deadline, now + 60_000)
    return false
  }

  add(now: number, row: Record<string, unknown>, single: () => string) {
    const data = (row.data ?? {}) as Record<string, unknown>
    const archive = row.action === 'archive-write'
      ? [data.archiveId, data.archiveSessionId, data.runtimeId, data.generation] : undefined
    const key = JSON.stringify([row.sessionId, row.connectionId, row.roomId, row.windowLabel, row.subsystem, archive,
      row.action, row.outcome, row.cmd ?? data.cmd, row.featureId ?? data.featureId, row.stage ?? data.stage,
      row.region ?? data.region, row.reason ?? data.reason, row.channel ?? data.channel, data.pane, data.type, data.errorClass, data.result, row.imageStatus, row.fontLoaded])
    let group = this.groups.get(key)
    if (!group) {
      group = { first: single(), start: now, end: now, repetitions: 0, total: 0, max: 0, timed: 0, items: 0 }
      this.groups.set(key, group)
      this.deadline = Math.min(this.deadline, now + 60_000)
    }
    group.end = now
    group.repetitions++
    const ms = row.durationMs ?? row.receiveToMountMs ?? data.durationMs
    if (typeof ms === 'number' && Number.isFinite(ms)) {
      group.timed++
      group.total += ms
      group.max = Math.max(group.max, ms)
    }
    if (row.action === 'filter' && typeof data.sourceLength === 'number' && typeof data.visibleCount === 'number') {
      group.sourceLength = data.sourceLength
      group.visibleCount = data.visibleCount
    }
    const items = row.count ?? data.count
    if (row.action === 'archive-write' && typeof items === 'number') group.items += items
    return group.repetitions === 1 ? group.first : ''
  }

  drain(write: (line: string) => void, now = Infinity) {
    if (now < this.deadline) return
    for (const g of this.groups.values()) {
      if (g.repetitions === 1) { write(g.first); continue }
      const r = JSON.parse(g.first)
      const { seq, kind, level, sessionId, connectionId, roomId, windowLabel, subsystem, action, outcome, cmd, region, imageStatus, fontLoaded } = r
      const { featureId, stage, reason, channel, pane, type, result } = r.data ?? r
      write(JSON.stringify({
        t: g.end, seq, kind, level, sessionId, connectionId, roomId, windowLabel, subsystem, action, outcome,
        cmd: cmd ?? r.data?.cmd, region: region ?? r.data?.region, imageStatus, fontLoaded, featureId, stage, reason, channel, pane, type, result,
        phase: 'summary', windowStart: g.start, windowEnd: g.end, repetitions: g.repetitions,
        ...(action === 'archive-write' && r.data && { data: {
          archiveId: r.data.archiveId, archiveSessionId: r.data.archiveSessionId,
          runtimeId: r.data.runtimeId, generation: r.data.generation,
        } }),
        errorClass: r.data?.errorClass, sourceLength: g.sourceLength, visibleCount: g.visibleCount,
        ...(g.items ? { eventCount: g.items } : {}),
        ...(g.timed ? { count: g.timed, durationMs: Math.round(g.total / g.timed), maxDurationMs: g.max } : {}),
      }))
    }
    this.groups.clear()
    this.reported.clear()
    this.deadline = Infinity
  }
}
