import { invoke, isTauri } from '@tauri-apps/api/core';
import { emit, listen } from '@tauri-apps/api/event';
import { diagnosticCollection, associateDiagnosticEvent, relatedDiagnosticEvents, subscribeDiagnosticAssociations, type DiagnosticCollection, type DiagnosticScope, type CollectionEndReason } from './collection.ts';
import { getDiagnosticContext } from './diagnosticLogger';

let initialized = false;
const LAST_COLLECTION_KEY = 'bb-colive-diagnostic-collection';
const COLLECTION_HISTORY_KEY = 'bb-colive-diagnostic-collections';
export function diagnosticCollectionHistory(): DiagnosticCollection[] {
  try {
    const values = JSON.parse(localStorage.getItem(COLLECTION_HISTORY_KEY) ?? '[]');
    return Array.isArray(values) ? values.filter((value: DiagnosticCollection) => value?.id && Array.isArray(value.scopes) && value.startedAt >= Date.now() - 3 * 86400000) : [];
  } catch { return []; }
}
export async function initializeDiagnosticCollection(main: boolean) {
  if (initialized || !isTauri()) return;
  initialized = true;
  if (main) {
    let last = '';
    diagnosticCollection.subscribe(() => {
      const current = diagnosticCollection.snapshot();
      if (!current) return;
      try {
        localStorage.setItem(LAST_COLLECTION_KEY, JSON.stringify(current));
        localStorage.setItem(COLLECTION_HISTORY_KEY, JSON.stringify([...diagnosticCollectionHistory().filter(item => item.id !== current.id), current]));
      } catch { /* Recording remains available without saved metadata. */ }
      const key = `${current.id}:${current.state}:${current.reason ?? ''}`;
      if (key === last) return;
      last = key;
      if (current.state === 'complete' && (current.reason === 'capacity' || current.reason === 'timeout')) {
        void invoke('diagnostic_collection_stop', { reason: current.reason }).catch(() => {});
      }
      getDiagnosticContext().record({ subsystem: 'diagnostics', action: 'collection', outcome: current.state, data: { collectionId: current.id, scopes: current.scopes.join(','), startedAt: current.startedAt, endedAt: current.endedAt, reason: current.reason, bytes: current.bytes } });
    });
  }
  await listen<DiagnosticCollection | null>('diagnostic:collection', ({ payload }) => diagnosticCollection.update(payload));
  let current = await invoke<DiagnosticCollection | null>('diagnostic_collection_status');
  if (!current && main) {
    try {
      const saved = JSON.parse(localStorage.getItem(LAST_COLLECTION_KEY) ?? 'null') as DiagnosticCollection | null;
      if (saved?.id && Array.isArray(saved.scopes) && Number.isFinite(saved.startedAt)) {
        current = saved.state === 'collecting' ? { ...saved, state: 'complete', reason: 'interrupted', endedAt: Math.min(Date.now(), saved.deadline) } : saved;
      }
    } catch { /* An unreadable summary does not start a collection. */ }
  }
  diagnosticCollection.update(current);
  subscribeDiagnosticAssociations(value => { void emit('diagnostic:association', [value]).catch(() => {}); });
  await listen<Array<{ collectionId: string; eventId: string; scope: DiagnosticScope }>>('diagnostic:association', ({ payload }) => {
    for (const value of payload) if (value.collectionId === diagnosticCollection.snapshot()?.id) associateDiagnosticEvent(value.eventId, value.scope, false);
  });
  if (main) await listen('diagnostic:association-ready', () => { void emit('diagnostic:association', relatedDiagnosticEvents()).catch(() => {}); });
  else await emit('diagnostic:association-ready');
  const timer = setInterval(() => {
    if (diagnosticCollection.snapshot()?.state === 'collecting') {
      void invoke<DiagnosticCollection | null>('diagnostic_collection_status').then(value => diagnosticCollection.update(value)).catch(() => {});
    }
  }, 1000);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
  if (main) {
    const { useConnection } = await import('../stores/connection');
    useConnection.subscribe((state, previous) => {
      const current = diagnosticCollection.snapshot();
      const disconnected = state.state.status === 'closed' && previous.state.status !== 'closed';
      if (!current || current.state !== 'collecting' || (!disconnected && state.state.roomId === previous.state.roomId)) return;
      diagnosticCollection.changeSession(disconnected || state.state.roomId === undefined ? null : String(state.state.roomId));
      if (diagnosticCollection.snapshot()?.state === 'complete') void stopDiagnosticCollection('session-changed');
    });
  }
}
export async function startDiagnosticCollection(scopes: DiagnosticScope[]) {
  const { flushWindowDiagnosticLogs } = await import('./windowDiagnosticBridge');
  const flushed = await flushWindowDiagnosticLogs();
  if (flushed.failed || flushed.pending) throw new Error('collection-flush-incomplete');
  const { useConnection } = await import('../stores/connection');
  const roomId = useConnection.getState().state.roomId;
  const current = await invoke<DiagnosticCollection>('diagnostic_collection_start', { scopes, session: roomId === undefined ? null : String(roomId) });
  diagnosticCollection.update(current);
}
export async function stopDiagnosticCollection(reason: CollectionEndReason = 'manual') {
  const current = await invoke<DiagnosticCollection | null>('diagnostic_collection_stop', { reason });
  diagnosticCollection.update(current);
}
