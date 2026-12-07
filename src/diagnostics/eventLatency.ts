import type { DanmakuEvent } from '../protocol/types.ts';
import type { DiagnosticRecordInput } from './diagnosticTypes.ts';

export interface DeliveryTiming {
  receivedAt: number;
  adaptedAt: number;
  queuedAt?: number;
  dispatchedAt?: number;
  connectionId?: string;
}

export function latencyFields(event: { deliveryTiming?: DeliveryTiming }, mountedAt?: number) {
  const t = event.deliveryTiming;
  if (!t) return {};
  return {
    receiveToAdaptMs: Math.max(0, t.adaptedAt - t.receivedAt),
    ...(t.queuedAt === undefined || t.dispatchedAt === undefined ? {} : { queueWaitMs: Math.max(0, t.dispatchedAt - t.queuedAt) }),
    ...(t.dispatchedAt === undefined ? {} : { receiveToDispatchMs: Math.max(0, t.dispatchedAt - t.receivedAt) }),
    ...(mountedAt === undefined ? {} : { receiveToMountMs: Math.max(0, mountedAt - t.receivedAt) }),
  };
}

export function createLatencyRecorder(record: (input: DiagnosticRecordInput) => void, detailed: () => boolean) {
  const groups = new Map<string, { phase: string; connectionId?: string; roomId?: number; count: number; total: number; max: number }>();
  return {
    sample(phase: string, durationMs: number, event?: Pick<DanmakuEvent, 'id' | 'roomId' | 'deliveryTiming'>) {
      if (!Number.isFinite(durationMs) || durationMs < 0) return;
      const connectionId = event?.deliveryTiming?.connectionId;
      const key = `${connectionId ?? ''}:${event?.roomId ?? ''}:${phase}`;
      const bucket = groups.get(key) ?? { phase, connectionId, roomId: event?.roomId, count: 0, total: 0, max: 0 };
      bucket.count++; bucket.total += durationMs; bucket.max = Math.max(bucket.max, durationMs);
      groups.set(key, bucket);
      if (detailed()) record({ subsystem: 'event', action: 'latency', outcome: 'observed', phase, durationMs,
        connectionId, roomId: event?.roomId, eventId: event?.id });
    },
    flush() {
      for (const bucket of groups.values()) record({ subsystem: 'event', action: 'latency', outcome: 'summary',
        phase: bucket.phase, connectionId: bucket.connectionId, roomId: bucket.roomId, durationMs: bucket.total / bucket.count,
        data: { count: bucket.count, maxDurationMs: bucket.max } });
      groups.clear();
    },
  };
}
