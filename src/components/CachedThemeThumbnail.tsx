import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {recordOperation} from '../diagnostics/operationDiagnostics';
import {ThemeThumbnailShell} from './ThemeThumbnailShell.tsx';
import {readThumbnailSourceVersion, subscribeThumbnailEnvironment} from './themeThumbnailPreparation.ts';

type CachedThumbnail = {themeId: string; version: string; image: Blob};
let database: Promise<IDBDatabase> | undefined;
function openCache() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('theme-library-thumbnails', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('thumbnails', {keyPath: 'themeId'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { database = undefined; throw error; });
}
async function readCache(themeId: string): Promise<CachedThumbnail | undefined> {
  const db = await openCache();
  return new Promise((resolve, reject) => {
    const request = db.transaction('thumbnails').objectStore('thumbnails').get(themeId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function writeCache(value: CachedThumbnail) {
  const db = await openCache();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('thumbnails', 'readwrite');
    transaction.objectStore('thumbnails').put(value);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
// 同一批就绪卡片共享下一次截屏。开始采集后新就绪的卡片必须等下一张。
let queuedViewport: Promise<HTMLImageElement> | undefined;
function captureViewport() {
  return queuedViewport ??= new Promise<void>(resolve => setTimeout(resolve, 64)).then(async () => {
    await nextFrame();
    queuedViewport = undefined;
    const pixels = await invoke<string>('capture_theme_thumbnail_viewport');
    const image = new Image();
    image.src = 'data:image/png;base64,' + pixels;
    await image.decode();
    return image;
  });
}
async function readyAssets(root: HTMLElement) {
  const documents = new Set<Document>([root.ownerDocument]);
  for (const frame of root.querySelectorAll('iframe')) {
    const document = frame.contentDocument;
    if (!document) throw new Error('thumbnail-external-document');
    documents.add(document);
  }
  for (const document of documents) {
    await document.fonts.ready;
    const bounds = document === root.ownerDocument ? root.getBoundingClientRect() : {left: 0, top: 0, right: document.documentElement.clientWidth, bottom: document.documentElement.clientHeight};
    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.left < bounds.right && rect.right > bounds.left && rect.top < bounds.bottom && rect.bottom > bounds.top && getComputedStyle(element).visibility !== 'hidden';
    };
    const images = document === root.ownerDocument ? root.querySelectorAll('img') : document.images;
    await Promise.all(Array.from(images).filter(visible).map(image => image.decode()));
    if (Array.from(document.fonts).some(font => font.status === 'error')) throw new Error('thumbnail-font-unavailable');
    const scope = document === root.ownerDocument ? root : document.body;
    const backgrounds = new Set<string>();
    for (const element of [scope, ...scope.querySelectorAll('*')]) {
      if (!visible(element)) continue;
      for (const pseudo of [null, '::before', '::after']) {
        const style = getComputedStyle(element, pseudo);
        const values = [style.backgroundImage, style.borderImageSource, style.maskImage, style.content];
        for (const value of values) for (const match of value.matchAll(/url\(["']?([^"')]+)["']?\)/g)) backgrounds.add(match[1]);
      }
    }
    await Promise.all([...backgrounds].map(async source => { const image = new Image(); image.src = source; await image.decode(); }));
  }
  await nextFrame();
  await nextFrame();
}

export function CachedThemeThumbnail({themeId, revision, preferences, disabled = false, children}: {
  themeId: string;
  revision: number;
  preferences: unknown;
  disabled?: boolean;
  children(onReady: () => void): ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const placeholder = useRef<HTMLDivElement>(null);
  const [environment, setEnvironment] = useState('');
  const [state, setState] = useState<{version: string; image?: string; render: boolean}>({version: '', render: false});
  const ready = useRef(false);
  const wake = useRef<() => void>(() => {});
  const onReady = useCallback(() => { ready.current = true; wake.current(); }, []);
  const preferencesVersion = JSON.stringify(preferences);
  useEffect(() => subscribeThumbnailEnvironment(root.current!, setEnvironment), []);
  useEffect(() => {
    if (!environment) return;
    const node = root.current!;
    let disposed = false, busy = false, attempted = false, scrolling = false;
    let captureTimer: ReturnType<typeof setTimeout>;
    let scrollTimer: ReturnType<typeof setTimeout>;
    let url: string | undefined;
    let version = '';
    let sourceVersion = '';
    ready.current = false;
    setState({version: '', render: disabled});
    const gallery = node.closest('.theme-workspace-home') as HTMLElement | null;
    const fullyVisible = () => {
      const box = node.getBoundingClientRect(), bounds = gallery?.getBoundingClientRect();
      const controls = gallery?.querySelector('.theme-library-controls')?.getBoundingClientRect();
      const top = Math.max(0, bounds?.top ?? 0, controls?.bottom ?? 0);
      const covered = Array.from(document.querySelectorAll('[data-ui-overlay],[role="dialog"],[role="menu"],[role="tooltip"],[data-radix-popper-content-wrapper]')).some(overlay => {
        const rect = overlay.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
      });
      return !covered && !document.hidden && box.width > 0 && box.top >= top && box.bottom <= Math.min(innerHeight, bounds?.bottom ?? innerHeight) && box.left >= 0 && box.right <= innerWidth;
    };
    const capture = async () => {
      if (disposed || disabled || busy || attempted || scrolling || !version || !ready.current || !fullyVisible()) return;
      busy = true;
      try {
        await readyAssets(node);
        if (disposed || scrolling || !fullyVisible()) return;
        const box = node.getBoundingClientRect(), viewport = [innerWidth, innerHeight, devicePixelRatio];
        const image = await captureViewport();
        if (disposed || scrolling || !fullyVisible()) return;
        const after = node.getBoundingClientRect();
        if (box.x !== after.x || box.y !== after.y || box.width !== after.width || box.height !== after.height || viewport.some((v, i) => v !== [innerWidth, innerHeight, devicePixelRatio][i])) return;
        const scale = image.naturalWidth / viewport[0];
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(box.width * scale);
        canvas.height = Math.round(box.height * scale);
        canvas.getContext('2d')!.drawImage(image, Math.round(box.x * scale), Math.round(box.y * scale), canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('thumbnail-encode-failed')), 'image/png'));
        if (disposed || scrolling) return;
        if (await readThumbnailSourceVersion(themeId) !== sourceVersion || disposed || scrolling) return;
        await writeCache({themeId, version, image: blob});
        recordOperation('event-personalization', 'thumbnail-cache', 'saved', { width: canvas.width, height: canvas.height, bytes: blob.size });
        if (disposed) return;
        attempted = true;
        url = URL.createObjectURL(blob);
        const decoded = new Image(); decoded.src = url; await decoded.decode();
        if (!disposed) setState({version, image: url, render: false});
      } catch { attempted = true; recordOperation('event-personalization', 'thumbnail-cache', 'failure', { errorClass: 'capture-or-resource' }); } finally { busy = false; }
    };
    const schedule = () => {
      if (!ready.current || attempted || disabled || !version) return;
      clearTimeout(captureTimer);
      captureTimer = setTimeout(() => void capture(), 96);
    };
    wake.current = schedule;
    const scroll = () => { scrolling = true; clearTimeout(captureTimer); clearTimeout(scrollTimer); scrollTimer = setTimeout(() => { scrolling = false; schedule(); }, 140); };
    gallery?.addEventListener('scroll', scroll, {passive: true});
    document.addEventListener('pointerup', schedule, {passive: true});
    document.addEventListener('keyup', schedule);
    document.addEventListener('visibilitychange', schedule);
    const observer = new IntersectionObserver(schedule, {threshold: 1}); observer.observe(node);
    void (async () => {
      if (disabled) return;
      try {
        sourceVersion = await readThumbnailSourceVersion(themeId);
        version = JSON.stringify([1, revision, sourceVersion, environment, preferencesVersion]);
        const cached = await readCache(themeId);
        if (disposed) return;
        if (cached?.version === version) {
          recordOperation('event-personalization', 'thumbnail-cache', 'hit');
          url = URL.createObjectURL(cached.image);
          const image = new Image(); image.src = url; await image.decode();
          if (!disposed) setState({version, image: url, render: false});
          return;
        }
        recordOperation('event-personalization', 'thumbnail-cache', cached ? 'invalidated' : 'miss');
      } catch { version = ''; recordOperation('event-personalization', 'thumbnail-cache', 'failure', { errorClass: 'cache-read' }); }
      if (!disposed) setState({version, render: true});
    })();
    return () => {
      disposed = true; clearTimeout(captureTimer); clearTimeout(scrollTimer); observer.disconnect(); gallery?.removeEventListener('scroll', scroll);
      document.removeEventListener('pointerup', schedule); document.removeEventListener('keyup', schedule); document.removeEventListener('visibilitychange', schedule);
      wake.current = () => {}; if (url) URL.revokeObjectURL(url);
    };
  }, [themeId, revision, environment, preferencesVersion, disabled]);
  return <div ref={root} className="theme-library-thumbnail-cache">
    {state.image ? <div className="theme-library-thumbnail is-rendered is-cached"><img data-theme-thumbnail-cache src={state.image} alt="" draggable={false} decoding="async" onError={() => setState({version: state.version, render: true})} /></div>
      : state.render ? children(onReady) : <ThemeThumbnailShell root={placeholder} failed={false} ready={false} />}
  </div>;
}
