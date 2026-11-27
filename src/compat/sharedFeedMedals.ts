import type { OverlayRect } from '../components/eventOverlayGeometry';

const medalSelector = '.fans-medal,yt-live-chat-author-medal-renderer,#chat-medal';

function isElement(value: unknown): value is HTMLElement {
  return Boolean(value && typeof value === 'object' && 'nodeType' in value && value.nodeType === 1);
}

export function compatibleMedalFromEvent(event: Pick<Event, 'target'> & Partial<Pick<Event, 'composedPath'>>, host: HTMLElement): HTMLElement | null {
  const path = event.composedPath?.() ?? [];
  for (const item of path) {
    if (item === host) break;
    if (isElement(item) && item.matches(medalSelector)) return item;
  }
  for (let node = isElement(event.target) ? event.target : null; node && node !== host; node = node.parentElement) {
    if (node.matches(medalSelector)) return node;
  }
  return null;
}

export function compatibleMedalAnchorRect(node: HTMLElement): OverlayRect | null {
  const view = node.ownerDocument.defaultView;
  if (!node.isConnected || !view) return null;
  const box = node.getBoundingClientRect();
  let left = Math.max(0, box.left), top = Math.max(0, box.top);
  let right = Math.min(view.innerWidth, box.right), bottom = Math.min(view.innerHeight, box.bottom);
  for (let parent = node.parentElement ?? (node.getRootNode?.() as ShadowRoot)?.host; parent; parent = parent.parentElement ?? (parent.getRootNode?.() as ShadowRoot)?.host) {
    const style = view.getComputedStyle(parent), clipX = /(auto|scroll|hidden|clip)/.test(style.overflowX), clipY = /(auto|scroll|hidden|clip)/.test(style.overflowY);
    if (clipX || clipY) {
      const bounds = parent.getBoundingClientRect();
      if (clipX) { left = Math.max(left, bounds.left); right = Math.min(right, bounds.right); }
      if (clipY) { top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom); }
    }
  }
  return right > left && bottom > top ? { left, top, right, bottom, width: right - left, height: bottom - top } : null;
}

export function observeSharedFeedMedals(host: HTMLElement, select: (node: HTMLElement) => void): () => void {
  const view = host.ownerDocument.defaultView;
  if (!view) return () => {};
  const roots = new Set<ParentNode>();
  const observer = new view.MutationObserver(() => mark(host));
  const mark = (root: ParentNode) => {
    if (!roots.has(root)) { roots.add(root); observer.observe(root, { childList: true, subtree: true }); }
    root.querySelectorAll<HTMLElement>(medalSelector).forEach(node => { node.setAttribute('role', 'button'); node.tabIndex = 0; });
    root.querySelectorAll<HTMLElement>('*').forEach(node => { if (node.shadowRoot) mark(node.shadowRoot); });
  };
  const activate = (event: Event) => {
    const key = event as KeyboardEvent;
    if (event.type === 'keydown' && (key.repeat || !['Enter', ' '].includes(key.key))) return;
    const node = compatibleMedalFromEvent(event, host);
    if (!node) return;
    event.preventDefault(); event.stopPropagation(); select(node);
  };
  mark(host);
  host.addEventListener('click', activate, true); host.addEventListener('keydown', activate, true);
  return () => { observer.disconnect(); host.removeEventListener('click', activate, true); host.removeEventListener('keydown', activate, true); };
}
