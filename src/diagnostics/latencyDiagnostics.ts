import { getDiagnosticContext } from './diagnosticLogger.ts';
import { collectionScopeFor } from './collection.ts';
import { createLatencyRecorder, latencyFields } from './eventLatency.ts';
import type { DanmakuEvent } from '../protocol/types.ts';

const recorder = createLatencyRecorder(record => getDiagnosticContext().record(record), () => Boolean(collectionScopeFor('scene')));
let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleFlush() {
  timer ??= setTimeout(flushLatencyDiagnostics, 30_000);
}
export function flushLatencyDiagnostics() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  recorder.flush();
}
export function recordEventDispatch(event: DanmakuEvent) {
  if (!event.deliveryTiming) return;
  event.deliveryTiming = { ...event.deliveryTiming, dispatchedAt: Date.now() };
  for (const [phase, duration] of Object.entries(latencyFields(event))) if (typeof duration === 'number') recorder.sample(phase, duration, event);
  scheduleFlush();
}
export function observeMainThreadLatency(): () => void {
  const stop = flushLatencyDiagnostics;
  if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('longtask')) return stop;
  const observer = new PerformanceObserver(list => {
    if (document.visibilityState !== 'visible') return;
    for (const entry of list.getEntries()) recorder.sample('main-thread-task', entry.duration);
    scheduleFlush();
  });
  observer.observe({ type: 'longtask' });
  return () => { observer.disconnect(); stop(); };
}
