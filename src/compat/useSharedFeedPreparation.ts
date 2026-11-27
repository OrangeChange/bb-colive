import { useSyncExternalStore } from 'react';
import type { SharedFeedPreparation } from './sharedFeedPreparation';

const subscribeReady = () => () => {};
const getReady = () => 'ready' as const;
export function useSharedFeedPreparation(preparation?: SharedFeedPreparation) {
  return useSyncExternalStore(preparation?.subscribe ?? subscribeReady, preparation?.getSnapshot ?? getReady);
}
