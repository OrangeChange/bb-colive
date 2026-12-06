import type { DiagnosticCollection } from './collection.ts';
import type { IssueMarker } from './diagnosticTypes.ts';
import type { DiagnosticExportSelection } from './diagnosticBridge.ts';

const RECENT_ACTION_MS = 30 * 60 * 1000;

export function selectDiagnosticExport(markers: readonly Pick<IssueMarker, 'id' | 'markedAt'>[], collection: DiagnosticCollection | null, now = Date.now()): { kind: 'marker' | 'collection' | 'recent'; selection: DiagnosticExportSelection } {
  const marker = [...markers].filter(item => now - item.markedAt <= RECENT_ACTION_MS).sort((a, b) => b.markedAt - a.markedAt)[0];
  const capture = collection && (collection.state === 'collecting' || now - (collection.endedAt ?? collection.deadline) <= RECENT_ACTION_MS) ? collection : null;
  const metadata = capture ? { collectionId: capture.id, includeDetails: false, collection: { scopes: capture.scopes, state: capture.state, reason: capture.reason, bytes: capture.bytes } } : {};
  if (marker && (!capture || marker.markedAt >= capture.startedAt)) {
    const from = marker.markedAt - 120000;
    const to = marker.markedAt + 180000;
    const overlaps = capture && capture.startedAt <= to && (capture.endedAt ?? now) >= from;
    return { kind: 'marker', selection: { from, to, ...(overlaps ? metadata : {}) } };
  }
  if (capture) return { kind: 'collection', selection: { from: capture.startedAt, to: capture.endedAt ?? now, ...metadata } };
  return { kind: 'recent', selection: {} };
}
