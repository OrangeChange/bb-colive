import { feedCoordinateScale } from '../events/feedDisplayScale';
import { createFeedGlide } from '../events/feedGlide';

type Mode = 'native' | 'laplace' | 'blivechat' | 'blivechat-open';
interface Options {
  mode: Mode;
  direction: 'top' | 'bottom';
  following(): boolean;
  onUserScroll(): void;
  onLatest?(): void;
  onTarget?(target: number): void;
}

export function attachSharedFeedFollowing(node: HTMLElement, options: Options) {
  const view = node.ownerDocument.defaultView!;
  const glide = createFeedGlide(node, options.direction);
  let tail: readonly string[] = [];
  let pending = false, frame = 0;
  let previous: string | undefined;
  const end = () => options.direction === 'top' ? 0 : Math.max(0, node.scrollHeight - node.clientHeight);
  const cancel = () => {
    pending = false;
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    glide.cancel();
  };
  const layout = () => {
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    if (!options.following()) { cancel(); return; }
    const target = end();
    // 虚拟列表补测历史行会让总高度缩短，按新行实际占位计算追加距离。
    const prior = pending && previous && (options.mode !== 'native' || options.direction === 'top')
      ? node.querySelector<HTMLElement>(`.event-row-slot[data-event-id="${CSS.escape(previous)}"]`) : null;
    const shift = prior ? (options.direction === 'top'
      ? (prior.getBoundingClientRect().top - (node.querySelector('.event-row-slot[data-index="0"]') ?? node).getBoundingClientRect().top) / feedCoordinateScale(node)
      : node.scrollHeight - node.scrollTop - (prior.getBoundingClientRect().bottom - node.getBoundingClientRect().top) / feedCoordinateScale(node)) : undefined;
    glide.move(target, pending, shift);
    options.onTarget?.(target);
    pending = false;
  };
  const user = (event: Event) => {
    if (event.defaultPrevented) return;
    if (event instanceof KeyboardEvent && event.composedPath().some(target => target instanceof Element && target !== node && target.matches('button,input,textarea,select,a[href],[role="button"],[role="textbox"],[role="slider"],[role="menuitem"],[contenteditable]:not([contenteditable="false"])'))) return;
    if (event instanceof KeyboardEvent && event.key === (options.direction === 'top' ? 'Home' : 'End')) {
      cancel(); options.onLatest?.(); layout(); event.preventDefault(); return;
    }
    if (event instanceof KeyboardEvent && !['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key)) return;
    if (event instanceof PointerEvent && event.target !== node) return;
    if (event instanceof WheelEvent) {
      const forward = options.direction === 'top' ? event.deltaY < 0 : event.deltaY > 0;
      if (forward && Math.abs(node.scrollTop - end()) <= 1) { options.onLatest?.(); return; }
    }
    cancel();
    options.onUserScroll();
  };
  const observer = new ResizeObserver(layout);
  observer.observe(node);
  const content = node.querySelector('.feed-virtual-viewport > div') ?? node.firstElementChild;
  if (content) observer.observe(content);
  const inputs = ['wheel','touchstart','pointerdown','keydown'];
  if (options.mode !== 'native') {
    node.addEventListener('load', layout, true);
    node.ownerDocument.fonts?.addEventListener('loadingdone', layout);
    for (const name of inputs) node.addEventListener(name, user);
  }
  return {
    get active() { return pending || glide.active; },
    append(next: readonly string[]) {
      const latest = next[next.length - 1], prior = tail[tail.length - 1];
      const added = tail.length > 0 && latest !== undefined && !tail.includes(latest);
      tail = next;
      if (!added || !options.following()) return;
      if (!pending) previous = prior;
      pending = true;
      if (options.mode === 'laplace' || options.direction === 'top') {
        // 先等当前 React 提交的虚拟行补测结束，赶在浏览器收缩滚动范围前补偿。
        queueMicrotask(() => { if (pending) layout(); });
      } else if (!frame) frame = view.requestAnimationFrame(layout);
    },
    seed(next: readonly string[]) { cancel(); tail = next; },
    layout, cancel,
    dispose() {
      cancel();
      observer.disconnect();
      node.removeEventListener('load', layout, true);
      node.ownerDocument.fonts?.removeEventListener('loadingdone', layout);
      for (const name of inputs) node.removeEventListener(name, user);
    },
  };
}
