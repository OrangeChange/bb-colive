import {applyArchivePaidTotal, type ArchiveAppendMutation} from './archiveEventMutations.ts';
import type {DanmakuEvent} from '../protocol/types.ts';

export function createArchivePaidAccumulator() {
  let mutations: ArchiveAppendMutation[] = [];
  return {
    append(payloads: readonly string[]) {
      for (const payload of payloads) {
        try {
          const event: unknown = JSON.parse(payload);
          if (event && typeof event === 'object' && !Array.isArray(event)) {
            mutations.push({kind: 'append', type: 'append', eventKey: '', event: event as DanmakuEvent});
          }
        } catch { /* Invalid historical payloads do not contribute revenue. */ }
      }
    },
    finish() {
      const total = applyArchivePaidTotal({total: 0, comboAmounts: {}, finalizedCombos: {}}, mutations).total;
      mutations = [];
      return total;
    },
  };
}
