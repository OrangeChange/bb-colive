import type { DanmakuEvent } from '../../protocol/types.ts';
import { stableCompatibleEventId } from '../compatibleLiveBridge.ts';

export function createSharedFeedSequence() {
  let next = 1;
  const sequences = new Map<string, number>();
  return (event: DanmakuEvent) => {
    const id = stableCompatibleEventId(event);
    let sequence = sequences.get(id);
    if (sequence === undefined) { sequence = next++; sequences.set(id, sequence); }
    return sequence;
  };
}
