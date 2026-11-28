import {invoke} from '@tauri-apps/api/core';

type VersionRequest = {resolve(value: string): void; reject(error: unknown): void};
let pendingVersions = new Map<string, VersionRequest[]>();
export function readThumbnailSourceVersion(themeId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!pendingVersions.size) queueMicrotask(() => {
      const requests = pendingVersions;
      pendingVersions = new Map();
      void invoke<Record<string, string | null>>('theme_thumbnail_source_versions', {themeIds: [...requests.keys()]})
        .then(versions => {
          for (const [id, waiting] of requests) for (const request of waiting) {
            const value = versions[id];
            if (typeof value === 'string') request.resolve(value);
            else request.reject(new Error('thumbnail-source-unavailable'));
          }
        }, error => { for (const waiting of requests.values()) for (const request of waiting) request.reject(error); });
    });
    const waiting = pendingVersions.get(themeId) ?? [];
    waiting.push({resolve, reject});
    pendingVersions.set(themeId, waiting);
  });
}

type Subscriber = {width?: number; receive(environment: string): void};
const environments = new WeakMap<Element, ReturnType<typeof createEnvironment>>();
function createEnvironment(gallery: Element) {
  const subscribers = new Map<Element, Subscriber>();
  const pending = new Set<Element>();
  let appearance: unknown[] | undefined;
  let timer: ReturnType<typeof setTimeout>;
  const publish = (nodes: Iterable<Element>) => {
    if (!appearance) {
      const css = getComputedStyle(gallery);
      appearance = [devicePixelRatio, document.documentElement.className, document.documentElement.dataset.theme,
        css.getPropertyValue('--color-bg'), css.getPropertyValue('--color-surface'), css.getPropertyValue('--color-accent'), css.fontFamily];
    }
    for (const node of nodes) {
      const subscriber = subscribers.get(node);
      if (subscriber?.width !== undefined) {
        const width = Math.round(Math.round(subscriber.width * devicePixelRatio) / devicePixelRatio * 1000) / 1000;
        subscriber.receive(JSON.stringify([width, ...appearance]));
      }
    }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { publish(pending); pending.clear(); }, 140);
  };
  const resize = new ResizeObserver(entries => {
    const added: Element[] = [];
    for (const entry of entries) {
      const subscriber = subscribers.get(entry.target);
      if (!subscriber) continue;
      const width = Math.round(entry.contentRect.width * 1000) / 1000;
      if (subscriber.width === undefined) added.push(entry.target);
      else if (subscriber.width !== width) pending.add(entry.target);
      subscriber.width = width;
    }
    if (added.length) publish(added);
    if (pending.size) schedule();
  });
  const mutation = new MutationObserver(() => { appearance = undefined; publish(subscribers.keys()); });
  mutation.observe(document.documentElement, {attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-software-scheme']});
  const viewportResize = () => {
    appearance = undefined;
    for (const node of subscribers.keys()) pending.add(node);
    schedule();
  };
  window.addEventListener('resize', viewportResize);
  return {
    subscribe(node: Element, receive: Subscriber['receive']) {
      subscribers.set(node, {receive});
      resize.observe(node);
      return () => {
        resize.unobserve(node); subscribers.delete(node); pending.delete(node);
        if (!subscribers.size) {
          clearTimeout(timer); resize.disconnect(); mutation.disconnect();
          window.removeEventListener('resize', viewportResize); environments.delete(gallery);
        }
      };
    },
  };
}

export function subscribeThumbnailEnvironment(node: HTMLElement, receive: Subscriber['receive']) {
  const gallery = node.closest('.theme-workspace-home') ?? node.parentElement!;
  let environment = environments.get(gallery);
  if (!environment) { environment = createEnvironment(gallery); environments.set(gallery, environment); }
  return environment.subscribe(node, receive);
}
