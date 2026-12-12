/** 同一批行共用退场截止时间，只为最近一批设置定时器。 */
export function createEventRemovalQueue<T>(remove: (due: ReadonlySet<T>) => void) {
  const deadlines = new Map<T, number>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let next = Infinity;
  const arm = (at: number) => {
    if (at >= next) return;
    clearTimeout(timer);
    next = at;
    timer = setTimeout(() => {
      next = Infinity;
      const due = new Set<T>();
      const now = performance.now();
      let following = Infinity;
      for (const [row, deadline] of deadlines) {
        if (deadline <= now) {
          due.add(row);
          deadlines.delete(row);
        } else following = Math.min(following, deadline);
      }
      arm(following);
      if (due.size) remove(due);
    }, Math.max(0, Math.ceil(at - performance.now())));
  };
  return {
    has: (row: T) => deadlines.has(row),
    add(rows: T[], duration: number) {
      const at = performance.now() + duration;
      for (const row of rows) if (!deadlines.has(row)) deadlines.set(row, at);
      if (rows.length) arm(at);
    },
    clear() {
      clearTimeout(timer);
      next = Infinity;
      deadlines.clear();
    },
  };
}
