export type SharedFeedPreparationState = 'loading' | 'ready' | 'error';

/** 同一主题的所有分区共享加载状态和重试。 */
export function createSharedFeedPreparation(prepare: () => Promise<void>) {
  let state: SharedFeedPreparationState = 'loading';
  const listeners = new Set<() => void>();
  const update = (next: SharedFeedPreparationState) => {
    state = next;
    listeners.forEach(listener => listener());
  };
  const run = () => {
    update('loading');
    void prepare().then(() => update('ready'), () => update('error'));
  };
  run();
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    retry() { if (state === 'error') run(); },
  };
}
export type SharedFeedPreparation = ReturnType<typeof createSharedFeedPreparation>;
