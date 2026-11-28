import { useUiLanguage } from "../i18n/react.ts";
import { uiText } from "../i18n/index.ts";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { ThemeDocument } from "../themes/themeTypes.ts";

type ThumbnailTask = { eligible(): boolean; position(): number; run(done: () => void): void };
const thumbnailQueues = new WeakMap<Element, ReturnType<typeof createThumbnailQueue>>();

function createThumbnailQueue() {
  const tasks: ThumbnailTask[] = [];
  let active: ThumbnailTask | null = null;
  let frame = 0;
  const wake = () => {
    if (active || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const task = tasks.filter(task => task.eligible()).map(task => ({ task, position: task.position() })).sort((a, b) => a.position - b.position)[0]?.task;
      if (!task) return;
      tasks.splice(tasks.indexOf(task), 1);
      active = task;
      task.run(() => {
        if (active !== task) return;
        active = null;
        wake();
      });
    });
  };
  return { wake, add(task: ThumbnailTask) {
    tasks.push(task);
    wake();
    return () => {
      const index = tasks.indexOf(task);
      if (index >= 0) tasks.splice(index, 1);
      if (active === task) active = null;
      wake();
    };
  } };
}

export function useThemeThumbnailDocument({ root, themeId, revision, load, waitForPreview = false }: {
  root: RefObject<HTMLDivElement | null>;
  themeId: string;
  revision: number;
  load: (themeId: string) => Promise<ThemeDocument>;
  waitForPreview?: boolean;
}) {
  const [document, setDocument] = useState<ThemeDocument | null>(null);
  const [failed, setFailed] = useState(false);
  const completion = useRef<(() => void) | null>(null);
  const onPreviewReady = useCallback(() => completion.current?.(), []);
  const onPreviewFailure = useCallback(() => { setFailed(true); completion.current?.(); }, []);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let disposed = false;
    let pending = false;
    let visible = false;
    let scrolling = false;
    let queued = false;
    let shown = false;
    let cancelTask: (() => void) | undefined;
    let loaded: ThemeDocument | null = null;
    const gallery = node.closest(".theme-workspace-home");
    let queue = gallery ? thumbnailQueues.get(gallery) : undefined;
    if (gallery && !queue) { queue = createThumbnailQueue(); thumbnailQueues.set(gallery, queue); }
    setDocument(null);
    setFailed(false);
    const start = () => {
      if (disposed || !visible || scrolling || shown || pending) return;
      if (queued) { queue?.wake(); return; }
      const eligible = () => !disposed && visible && !scrolling;
      const run = async (done: () => void) => {
        queued = false;
        pending = true;
        completion.current = done;
        try {
          loaded ??= await load(themeId);
          if (!eligible()) { done(); return; }
          shown = true;
          setDocument(loaded);
          if (!waitForPreview) done();
        } catch {
          if (!disposed) setFailed(true);
          done();
        } finally { pending = false; }
      };
      if (queue) {
        queued = true;
        cancelTask = queue.add({ eligible, run, position: () => {
          const bounds = node.getBoundingClientRect();
          const viewport = gallery!.getBoundingClientRect();
          return bounds.bottom > viewport.top && bounds.top < viewport.bottom ? Math.max(0, bounds.top - viewport.top) : Infinity;
        } });
      } else void run(() => {});
    };
    if (typeof IntersectionObserver === "undefined") {
      visible = true;
      start();
      return () => { disposed = true; cancelTask?.(); completion.current = null; };
    }
    const scrollContainer = node.closest(".theme-workspace-home") ?? node.ownerDocument;
    let scrollEndFrame = 0;
    let scrollEndTimer: ReturnType<typeof setTimeout> | undefined;
    const nativeScrollEnd = "onscrollend" in scrollContainer;
    const onScrollEnd = () => {
      cancelAnimationFrame(scrollEndFrame);
      scrollEndFrame = requestAnimationFrame(() => {
        scrollEndFrame = requestAnimationFrame(() => { scrolling = false; start(); });
      });
    };
    const onScroll = () => {
      scrolling = true;
      cancelAnimationFrame(scrollEndFrame);
      if (!nativeScrollEnd) {
        clearTimeout(scrollEndTimer);
        scrollEndTimer = setTimeout(onScrollEnd, 120);
      }
    };
    scrollContainer.addEventListener("scroll", onScroll, { passive: true });
    scrollContainer.addEventListener("scrollend", onScrollEnd);
    const observer = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) start();
    }, { rootMargin: "120px" });
    observer.observe(node);
    return () => {
      disposed = true;
      observer.disconnect();
      scrollContainer.removeEventListener("scroll", onScroll);
      scrollContainer.removeEventListener("scrollend", onScrollEnd);
      cancelAnimationFrame(scrollEndFrame);
      clearTimeout(scrollEndTimer);
      cancelTask?.();
      completion.current = null;
    };
  }, [load, revision, root, themeId, waitForPreview]);
  return { document, failed, onPreviewReady, onPreviewFailure };
}

export function ThemeThumbnailShell({ root, failed, ready, full = false, children }: {
  root: RefObject<HTMLDivElement | null>;
  failed: boolean;
  ready: boolean;
  full?: boolean;
  children?: ReactNode;
}) {
  useUiLanguage();
  const className = "theme-library-thumbnail" + (ready ? " is-rendered" : failed ? " is-error" : " is-loading") + (full ? " is-full" : "");
  if (failed) return <div ref={root} className={className} role="status"><span>{uiText("themeThumbnailShell.ThemeThumbnailShell")}</span></div>;
  if (!ready) return <div ref={root} className={className} role="status"><span>{uiText("themeThumbnailShell.aria_label")}</span></div>;
  return <div ref={root} className={className} aria-label={full ? uiText("themeThumbnailShell.aria_label2") : uiText("themeThumbnailShell.aria_label3")}><div className="theme-library-thumbnail-frame">{children}</div></div>;
}
