// 每次追加只更新目的地。按剩余距离追赶，连续到达时不累加动画时长。
export function createFeedGlide(node: HTMLElement, direction: 'top' | 'bottom') {
  const view = node.ownerDocument.defaultView!;
  const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0, last = 0, position = 0, duration = 0;
  let width = node.clientWidth, height = node.clientHeight, bottom = node.scrollHeight - height;
  let target = direction === 'top' ? 0 : bottom;
  const cancel = () => {
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
  };
  const write = (next: number) => {
    position = next;
    if (Math.abs(node.scrollTop - next) > .5) node.scrollTop = next;
  };
  const tick = (time: number) => {
    const elapsed = Math.max(0, time - last);
    last = time;
    frame = 0;
    if (elapsed >= duration || Math.abs(target - position) < 1 || reduced.matches) {
      write(target);
      return;
    }
    const fraction = elapsed / duration;
    write(position + (target - position) * fraction * (2 - fraction));
    duration -= elapsed;
    frame = view.requestAnimationFrame(tick);
  };
  return {
    get active() { return !!frame; },
    cancel,
    move(next: number, appended: boolean, shift?: number) {
      const resized = width !== node.clientWidth || height !== node.clientHeight;
      width = node.clientWidth;
      height = node.clientHeight;
      const growth = node.scrollHeight - height - bottom;
      bottom = node.scrollHeight - height;
      const previousTarget = target;
      target = next;
      if (resized || !height || reduced.matches || (!appended && !frame)) {
        cancel();
        write(target);
        return;
      }
      if (!appended && next === previousTarget && !growth) return;
      const outstanding = frame ? position - previousTarget : 0;
      const distance = direction === 'top'
        ? -(shift ?? growth) - outstanding
        : shift === undefined ? next - node.scrollTop : shift - outstanding;
      const limit = Math.min(height * .85, 320);
      const remaining = Math.max(-limit, Math.min(limit, distance));
      if (direction === 'top' ? remaining >= -1 : remaining <= 1) {
        cancel();
        write(target);
        return;
      }
      write(Math.max(0, Math.min(bottom, target - remaining)));
      duration = frame ? Math.min(105, Math.max(65, duration)) : 165;
      if (!frame) {
        last = view.performance.now();
        frame = view.requestAnimationFrame(tick);
      }
    },
  };
}
