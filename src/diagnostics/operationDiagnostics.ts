import { getDiagnosticContext, DiagnosticStreamLogger } from './diagnosticLogger.ts';
import { invoke } from '@tauri-apps/api/core';
import { collectionScopeFor, associateDiagnosticEvent } from './collection.ts';
import { recordFeatureActivity } from './featureDiagnostics.ts';

let details: DiagnosticStreamLogger | undefined;
export function recordOperation(featureId: string, action: string, outcome: string, data: Record<string, unknown> = {}, detail?: Record<string, unknown>) {
  try {
    const stage = (['failure', 'failed', 'blocked'].includes(outcome) || featureId === 'danmaku-sending' && action === 'send' && ['login', 'fast', 'long', 'muted', 'unavailableEmoticon', 'unknown'].includes(outcome)) ? 'failure' : ['cancelled', 'cancel'].includes(outcome) ? 'cancel' : ['started', 'queued', 'running'].includes(outcome) ? 'request' : ['skipped','ignored'].includes(outcome) ? 'skip' : outcome === 'partial' ? 'partial' : 'success';
    recordFeatureActivity(featureId, stage, outcome, 'app');
    const { eventId, requestId, roomId, ...values } = data;
    getDiagnosticContext().record({ subsystem: featureId, action, outcome,
      eventId: typeof eventId === 'string' ? eventId : undefined,
      requestId: typeof requestId === 'string' ? requestId : undefined,
      roomId: typeof roomId === 'number' ? roomId : undefined,
      data: { ...values, featureId, stage },
    });
    const scope = collectionScopeFor(featureId);
    if (detail && scope) {
      if (typeof eventId === 'string') associateDiagnosticEvent(eventId, scope);
      details ??= new DiagnosticStreamLogger({ stream: 'source', invoke: (command, args) => invoke(command, args) });
      details.record({ eventId: typeof eventId === 'string' ? eventId : undefined,
        roomId: typeof roomId === 'number' ? roomId : undefined,
        record: { featureId, action, outcome, requestId, data: values, detail },
      });
    }
  } catch { /* Recording never interrupts the operation. */ }
}
