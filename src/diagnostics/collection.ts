export const DETAIL_DURATION_MS = 5 * 60 * 1000;
export const DETAIL_CAPACITY_BYTES = 32 * 1024 * 1024;
export const DIAGNOSTIC_SCOPES = ['scene', 'translation', 'voice', 'event-personalization', 'floating-windows', 'browser-output', 'live-control', 'review-archive', 'debug', 'session', 'software-updates'] as const;
export type DiagnosticScope = typeof DIAGNOSTIC_SCOPES[number];
export type CollectionEndReason = 'manual' | 'timeout' | 'capacity' | 'session-changed' | 'exit' | 'interrupted';
export interface DiagnosticCollection {
  id: string;
  scopes: DiagnosticScope[];
  session: string | null;
  startedAt: number;
  deadline: number;
  endedAt?: number;
  state: 'collecting' | 'complete';
  reason?: CollectionEndReason;
  bytes: number;
}
const SESSION_SCOPES = new Set<DiagnosticScope>(['scene', 'translation', 'voice', 'event-personalization', 'floating-windows', 'browser-output', 'debug']);

export function createDiagnosticCollection({ now = Date.now }: { now?: () => number } = {}) {
  let current: DiagnosticCollection | null = null;
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  const stop = (reason: CollectionEndReason) => {
    if (current?.state !== 'collecting') return;
    current = { ...current, state: 'complete', endedAt: now(), reason };
    notify();
  };
  const expire = () => { if (current?.state === 'collecting' && now() >= current.deadline) stop('timeout'); };
  return {
    start(scopes: readonly string[], session: string | null) {
      expire();
      if (current?.state === 'collecting') throw new Error('collection-active');
      const selected = DIAGNOSTIC_SCOPES.filter(scope => scopes.includes(scope));
      if (!selected.length) throw new Error('collection-scope-required');
      const startedAt = now();
      current = { id: `collection-${crypto.randomUUID()}`, scopes: selected, session, startedAt, deadline: startedAt + DETAIL_DURATION_MS, state: 'collecting', bytes: 0 };
      notify();
      return { ...current, scopes: [...selected] };
    },
    stop,
    update(value: DiagnosticCollection | null) { current = value ? { ...value, scopes: [...value.scopes] } : null; notify(); },
    snapshot() { expire(); return current ? { ...current, scopes: [...current.scopes] } : null; },
    accepts(scope: string) { expire(); return current?.state === 'collecting' && current.scopes.includes(scope as DiagnosticScope); },
    accept(scope: string, bytes: number): string | null {
      expire();
      if (current?.state !== 'collecting' || !current.scopes.includes(scope as DiagnosticScope)) return null;
      if (!Number.isFinite(bytes) || bytes < 0 || current.bytes + bytes > DETAIL_CAPACITY_BYTES) { stop('capacity'); return null; }
      current.bytes += bytes;
      return current.id;
    },
    changeSession(session: string | null) {
      if (current?.state === 'collecting' && current.session !== session && current.scopes.some(scope => SESSION_SCOPES.has(scope))) stop('session-changed');
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

export const diagnosticCollection = createDiagnosticCollection();
let relatedCollection = '';
const relatedEvents = new Map<string, DiagnosticScope>();
const relatedListeners = new Set<(value: { collectionId: string; eventId: string; scope: DiagnosticScope }) => void>();
export function relatedDiagnosticEvents() {
  const current = diagnosticCollection.snapshot();
  if (current?.id !== relatedCollection) { relatedEvents.clear(); relatedCollection = current?.id ?? ''; }
  return [...relatedEvents].map(([eventId, scope]) => ({ collectionId: relatedCollection, eventId, scope }));
}
export function associateDiagnosticEvent(eventId: string, scope: DiagnosticScope, publish = true) {
  relatedDiagnosticEvents();
  if (!eventId || !diagnosticCollection.accepts(scope) || relatedEvents.has(eventId)) return;
  relatedEvents.set(eventId, scope);
  if (publish) for (const listener of relatedListeners) listener({ collectionId: relatedCollection, eventId, scope });
}
export function subscribeDiagnosticAssociations(listener: (value: { collectionId: string; eventId: string; scope: DiagnosticScope }) => void) {
  relatedListeners.add(listener); return () => { relatedListeners.delete(listener); };
}
export function relatedDiagnosticScope(eventId: unknown): DiagnosticScope | undefined {
  relatedDiagnosticEvents();
  const scope = typeof eventId === 'string' ? relatedEvents.get(eventId) : undefined;
  return scope && diagnosticCollection.accepts(scope) ? scope : undefined;
}

/** Map feature names to the selected content scope. */
export function collectionScopeFor(feature: string): DiagnosticScope | undefined {
  const current = diagnosticCollection.snapshot();
  if (current?.state !== 'collecting') return undefined;
  const aliases: Record<string, DiagnosticScope> = { 'danmaku-sending': 'scene', 'personal-broadcast': 'voice', 'gift-effects': 'scene', 'event-interaction': 'scene', 'room-insights': 'scene', 'cloud-recovery': 'review-archive' };
  const scope = aliases[feature] ?? feature;
  if (current.scopes.includes(scope as DiagnosticScope)) return scope as DiagnosticScope;
  return undefined;
}
