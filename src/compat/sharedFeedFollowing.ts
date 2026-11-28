import { advanceSharedFeedMotion, type SharedFeedMotionState } from './laplace/sharedFeedMotion';

type Mode = 'laplace' | 'blivechat' | 'blivechat-open';
interface Options { mode: Mode; direction: 'top' | 'bottom'; following(): boolean; onUserScroll(): void; onLatest?(): void }

/** 虚拟列表保留阅读锚点，跟随器只负责新事件的运动和跟随中的布局补偿。 */
export function attachSharedFeedFollowing(node: HTMLElement, options: Options) {
  const view = node.ownerDocument.defaultView!;
  let motion: SharedFeedMotionState | null = null;
  let automatic = false, disposed = false, pendingLayout = false, settling = false;
  let target = 0, request = 0, frame = 0, layoutFrame = 0;
  let lastArrival: number | undefined, interval = 1000, smoothed = true;
  let remainingMs = 0, lastFrame: number | undefined;
  const end = () => options.direction === 'top' ? 0 : Math.max(0, node.scrollHeight - node.clientHeight);
  const atTarget = () => Math.abs(node.scrollTop - Math.min(target, end())) <= 1;
  const stop = () => {
    request++; automatic = false; settling = false; remainingMs = 0; lastFrame = undefined;
    if (frame) view.cancelAnimationFrame(frame); frame = 0;
  };
  const write = (top: number, behavior: ScrollBehavior = 'auto') => node.scrollTo({ top, behavior }) as unknown as Promise<void> | undefined;
  const automaticWrite = () => {
    automatic = true; settling = true;
    target = end();
    const token = ++request;
    write(target);
    let previous = `${node.scrollHeight}:${node.clientHeight}:${node.scrollTop}`;
    const settle = () => {
      if (disposed || token !== request || !automatic) return;
      const next = end();
      const geometry = `${node.scrollHeight}:${node.clientHeight}:${node.scrollTop}`;
      if (Math.abs(node.scrollTop - next) <= 1 && previous === geometry) {
        frame = 0; finish(); return;
      }
      target = next; previous = geometry;
      if (Math.abs(node.scrollTop - target) > .5) write(target);
      frame = view.requestAnimationFrame(settle);
    };
    if (frame) view.cancelAnimationFrame(frame);
    frame = view.requestAnimationFrame(settle);
  };
  const finish = () => {
    automatic = false; settling = false; remainingMs = 0; lastFrame = undefined;
    if (pendingLayout) { pendingLayout = false; layout(); }
  };
  const layout = () => {
    if (disposed || !options.following()) return;
    pendingLayout = true;
    if (automatic || layoutFrame) return;
    layoutFrame = view.requestAnimationFrame(() => {
      layoutFrame = 0; pendingLayout = false;
      if (!options.following() || disposed) return;
      target = end();
      if (Math.abs(node.scrollTop - target) > .5) automaticWrite();
    });
  };
  const tick = (time: number) => {
    if (disposed || !automatic) return;
    if (lastFrame === undefined) { lastFrame = time; frame = view.requestAnimationFrame(tick); return; }
    target = end();
    const elapsed = time - lastFrame, distance = target - node.scrollTop;
    if (remainingMs <= elapsed || Math.abs(distance) >= 400 || elapsed >= 1000) { frame = 0; automaticWrite(); return; }
    write(node.scrollTop + distance * elapsed / remainingMs);
    remainingMs -= elapsed; lastFrame = time; frame = view.requestAnimationFrame(tick);
  };
  const follow = (smooth: boolean) => {
    const next = end();
    if (Math.abs(node.scrollTop - next) <= .5) { automaticWrite(); return; }
    if (!smooth || view.matchMedia('(prefers-reduced-motion: reduce)').matches) { stop(); target = next; automaticWrite(); return; }
    if (options.mode !== 'laplace') {
      target = next;
      if (Math.abs(target - node.scrollTop) >= 400) { stop(); automaticWrite(); return; }
      remainingMs += options.mode === 'blivechat' ? 84 : 86;
      if (!automatic) { automatic = true; lastFrame = undefined; frame = view.requestAnimationFrame(tick); }
      return;
    }
    if (automatic && target === next) return;
    target = next; automatic = true; settling = false;
    const token = ++request;
    const completion = write(target, 'smooth');
    completion?.then(() => { if (!disposed && token === request && automatic && atTarget()) finish(); });
  };
  const scrollEnd = () => { if (automatic && !settling && options.mode === 'laplace' && atTarget()) finish(); };
  const scroll = () => { if (automatic && !settling && options.mode === 'laplace' && atTarget()) finish(); };
  const user = (event: Event) => {
    if (event.defaultPrevented) return;
    if (event instanceof KeyboardEvent && event.composedPath().some(target => target instanceof Element && target !== node && target.matches('button,input,textarea,select,a[href],[role="button"],[role="textbox"],[role="slider"],[role="menuitem"],[contenteditable]:not([contenteditable="false"])'))) return;
    if (event instanceof KeyboardEvent && event.key === (options.direction === 'top' ? 'Home' : 'End')) {
      stop(); options.onLatest?.(); automaticWrite(); event.preventDefault(); return;
    }
    if (event instanceof KeyboardEvent && !['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)) return;
    if (event instanceof PointerEvent && event.target !== node) return;
    if (event instanceof WheelEvent) {
      const forward = options.direction === 'top' ? event.deltaY < 0 : event.deltaY > 0;
      if (forward && Math.abs(node.scrollTop - end()) <= 1) { options.onLatest?.(); return; }
    }
    const wasAutomatic = automatic;
    stop(); pendingLayout = false;
    if (layoutFrame) view.cancelAnimationFrame(layoutFrame); layoutFrame = 0;
    if (wasAutomatic && options.mode === 'laplace') write(node.scrollTop);
    options.onUserScroll();
  };
  const observer = new ResizeObserver(layout); observer.observe(node);
  const content = node.querySelector('.feed-virtual-viewport') ?? node.firstElementChild;
  if (content) observer.observe(content);
  node.addEventListener('load', layout, true); node.ownerDocument.fonts?.addEventListener('loadingdone', layout);
  node.addEventListener('scrollend', scrollEnd); node.addEventListener('scroll', scroll);
  node.addEventListener('wheel', user, {passive:true}); node.addEventListener('touchstart', user, {passive:true});
  node.addEventListener('pointerdown', user); node.addEventListener('keydown', user);
  return {
    get active() { return automatic; },
    append(tail: readonly string[], now = Date.now()) {
      const prior = motion; motion = advanceSharedFeedMotion(prior, tail, now);
      if (!prior || !tail.some(id => !prior.tail.includes(id))) return;
      if (lastArrival !== undefined) interval = .9 * interval + .1 * (now - lastArrival);
      lastArrival = now;
      if (smoothed ? interval < 400 : interval > 450) smoothed = !smoothed;
      if (options.following()) follow(options.mode === 'laplace' ? motion.arrivals.length <= 6 : smoothed);
    },
    seed(tail: readonly string[]) { motion = { tail, arrivals: [] }; lastArrival = undefined; interval = 1000; smoothed = true; },
    layout,
    cancel() { const wasAutomatic = automatic; stop(); if (wasAutomatic && options.mode === 'laplace') write(node.scrollTop); },
    dispose() {
      disposed = true; stop(); if (layoutFrame) view.cancelAnimationFrame(layoutFrame); observer.disconnect();
      node.removeEventListener('load', layout, true); node.ownerDocument.fonts?.removeEventListener('loadingdone', layout);
      node.removeEventListener('scrollend', scrollEnd); node.removeEventListener('scroll', scroll);
      node.removeEventListener('wheel', user); node.removeEventListener('touchstart', user); node.removeEventListener('pointerdown', user); node.removeEventListener('keydown', user);
    },
  };
}
