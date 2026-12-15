import { createFeedGlide, feedGlideLimit } from "./feedGlide.ts";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { getLatestScrollTop, getRetainedFeedWindowStart, type LiveScrollDirection } from "./feedScroll.ts";

const visualOnlyStyleProperties = new Set(["opacity", "transform", "transform-origin", "translate", "rotate", "scale", "filter", "backdrop-filter", "will-change"]);

export function useRetainedFeedWindow<T>(events: readonly T[], start: number, size: number, following: RefObject<boolean>, setStart: (start: number) => void, idOf: (event: T) => string, viewKey: string) {
  const previous = useRef<{ events: readonly T[]; ids: string[]; start: number; viewKey: string } | null>(null);
  const prior = previous.current;
  const retainedStart = prior && prior.events !== events && prior.start === start && prior.viewKey === viewKey && !following.current
    ? getRetainedFeedWindowStart(prior.ids, events.map(idOf), size) ?? start
    : start;
  useLayoutEffect(() => {
    previous.current = { events, ids: events.slice(retainedStart, retainedStart + size).map(idOf), start: retainedStart, viewKey };
    if (retainedStart !== start) setStart(retainedStart);
  }, [events, retainedStart, start, size, setStart, idOf, viewKey]);
  return retainedStart;
}

export function useCompatibleFeedNode(container: HTMLElement | null, enabled: boolean) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!container || !enabled) { setNode(null); return; }
    let doc: Document | null = null;
    let inner: MutationObserver | undefined;
    const locate = () => {
      const next = container.querySelector("iframe")?.contentDocument ?? null;
      if (next !== doc) {
        inner?.disconnect();
        doc = next;
        if (doc) {
          inner = new MutationObserver(locate);
          inner.observe(doc, { childList: true, subtree: true });
        }
      }
      const scroller = doc?.querySelector<HTMLElement>("#item-scroller,.scroll-area") ?? null;
      setNode(scroller);
    };
    const outer = new MutationObserver(locate);
    outer.observe(container, { childList: true, subtree: true });
    container.addEventListener("load", locate, true);
    locate();
    return () => { outer.disconnect(); inner?.disconnect(); container.removeEventListener("load", locate, true); };
  }, [container, enabled]);
  return node;
}

// 只预热当前原生输出使用的内置正文字体，缺字回退仍按需加载。
export function useOutputFonts(node: HTMLElement | null, family: string | undefined) {
  useEffect(() => {
    if (!node || family !== "MiSans") return;
    const primary = getComputedStyle(node).getPropertyValue("--event-font-family").split(",")[0].trim();
    if (primary && !/^["']?MiSans["']?$/i.test(primary)) return;
    for (const weight of [400, 500, 600]) {
      void node.ownerDocument.fonts.load(`${weight} 16px "MiSans"`).catch(() => {});
    }
  }, [node, family]);
}

export type LocalFeedReadingState = { direction: LiveScrollDirection; resetKey?: string | number; following: boolean; anchorId?: string; offset: number; previousIds: string[]; scrollTop: number };

export function useLocalFeedReading(node: HTMLElement | null, direction: LiveScrollDirection, enabled = true, resetKey?: string | number, retainedIds?: readonly string[], shared?: RefObject<LocalFeedReadingState | null>, offscreen?: Set<string>, dynamic = true) {
  const retained = useRef<ReadonlySet<string> | undefined>(undefined);
  const localSaved = useRef<LocalFeedReadingState | null>(null);
  const saved = shared ?? localSaved;
  retained.current = retainedIds ? new Set(retainedIds) : undefined;
  useLayoutEffect(() => {
    if (!enabled || !node?.isConnected || !node.ownerDocument.defaultView) return;
    const prior = saved.current?.resetKey === resetKey ? saved.current : null;
    let following = prior?.following ?? true;
    let anchorId = prior?.anchorId;
    let offset = prior?.offset ?? 0;
    let previousIds = prior?.previousIds ?? [];
    const glide = createFeedGlide(node, direction);
    const items = node.id === "item-scroller" ? node.querySelector<HTMLElement>("#chat-items") ?? node.querySelector<HTMLElement>("#items") : null;
    const laplace = node.classList.contains("scroll-area") && node.ownerDocument !== document;
    let motion: Animation | undefined;
    let edge: HTMLElement | undefined, previousEdge: HTMLElement | undefined;
    let scheduled = 0;
    let user = false;
    let userTimer = 0;
    const save = (scrollTop = node.scrollTop) => { saved.current = { direction, resetKey, following, anchorId, offset, previousIds, scrollTop }; };
    const observedRows = new Set<HTMLElement>();
    const rows = () => [...node.querySelectorAll<HTMLElement>("[data-event-id],[data-compatible-event-id]")];
    const idOf = (row: HTMLElement) => row.dataset.compatibleEventId ?? row.dataset.eventId;
    const capture = () => {
      const current = rows();
      previousIds = current.map(idOf).filter((id): id is string => id !== undefined);
      const top = node.getBoundingClientRect().top;
      const anchor = current.find(row => row.getBoundingClientRect().bottom > top);
      if (anchor) {
        anchorId = idOf(anchor);
        offset = anchor.getBoundingClientRect().top - node.getBoundingClientRect().top;
      }
    };
    // 只处理已确认离开原生输出视口的行，保留边缘行及尚未测量行的完整动画。
    const visibility = offscreen && new IntersectionObserver(entries => {
      for (const entry of entries) {
        const row = entry.target as HTMLElement;
        const id = idOf(row);
        if (!id || !observedRows.has(row)) continue;
        if (entry.isIntersecting) {
          offscreen.delete(id);
          continue;
        }
        offscreen.add(id);
        const content = row.querySelector<HTMLElement>(".event-row");
        for (const animation of content?.getAnimations() ?? []) {
          if (animation instanceof CSSTransition && (animation.transitionProperty === "transform" || animation.transitionProperty === "opacity")) animation.finish();
        }
      }
    }, { root: node, rootMargin: "16px 0px" });
    const observeRows = (currentRows: HTMLElement[]) => {
      edge = direction === "top" ? currentRows[0] : currentRows[currentRows.length - 1];
      const currentSet = new Set(currentRows);
      for (const row of observedRows) if (!currentSet.has(row)) {
        resize.unobserve(row);
        visibility?.unobserve(row);
        const id = idOf(row);
        if (id) offscreen?.delete(id);
        observedRows.delete(row);
      }
      let added = false;
      for (const row of currentRows) if (!observedRows.has(row)) {
        added = true;
        observedRows.add(row);
        resize.observe(row, { box: "border-box" });
        visibility?.observe(row);
      }
      return added;
    };
    const restore = () => {
      scheduled = 0;
      if (following) {
        const target = getLatestScrollTop(direction, node.scrollHeight, node.clientHeight);
        const appended = dynamic && !!previousEdge && !!edge && edge !== previousEdge && observedRows.has(previousEdge);
        let shift: number | undefined;
        if (appended && edge && previousEdge) {
          // 输出列表淘汰首行后总高度可以不变，按保留行到新边缘的距离推进。
          shift = direction === "top" ? previousEdge.offsetTop - edge.offsetTop
            : edge.offsetTop + edge.offsetHeight - previousEdge.offsetTop - previousEdge.offsetHeight;
        }
        previousEdge = edge;
        if (items) {
          // BLC 的渲染器会主动贴底，保留它的滚动位置，只补偿列表的可见位移。
          if (Math.abs(node.scrollTop - target) > .5) node.scrollTop = target;
          if (shift && node.scrollHeight > node.clientHeight && !node.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const running = motion?.playState === "running";
            const transform = running && getComputedStyle(items).transform;
            const offset = transform && transform !== "none" ? new DOMMatrix(transform).m42 : 0;
            const limit = feedGlideLimit(node.clientHeight);
            const distance = Math.max(-limit, Math.min(limit, offset + (direction === "top" ? -shift : shift)));
            motion?.cancel();
            motion = items.animate([{transform: `translateY(${distance}px)`}, {transform: "none"}],
              {duration: running ? 95 : 165, easing: "ease-out"});
          }
        } else if (!laplace) glide.move(target, appended, shift);
        save(target);
        return;
      }
      previousEdge = edge;
      const currentRows = rows();
      const byId = new Map(currentRows.map(row => [idOf(row), row]));
      if (anchorId) {
        if (!previousIds.length && currentRows.length && !byId.has(anchorId) && !retained.current?.has(anchorId)) {
          const replacement = direction === "top" ? currentRows[currentRows.length - 1] : currentRows[0];
          anchorId = idOf(replacement) ?? anchorId;
          offset = direction === "top" ? Math.max(0, node.clientHeight - replacement.getBoundingClientRect().height) : 0;
          node.scrollTop += replacement.getBoundingClientRect().top - node.getBoundingClientRect().top - offset;
        }
        const index = previousIds.indexOf(anchorId);
        const existing = byId.get(anchorId);
        const temporarilyMissing = !existing && retained.current?.has(anchorId);
        const anchor = existing ?? (temporarilyMissing || index < 0 ? undefined :
          previousIds.slice(index + 1).map(id => byId.get(id)).find(Boolean)
          ?? previousIds.slice(0, index).reverse().map(id => byId.get(id)).find(Boolean));
        if (anchor) {
          node.scrollTop += anchor.getBoundingClientRect().top - node.getBoundingClientRect().top - offset;
          if (!existing) {
            anchorId = idOf(anchor);
            offset = anchor.getBoundingClientRect().top - node.getBoundingClientRect().top;
          }
        }
        if (temporarilyMissing) return;
      }
      previousIds = currentRows.map(idOf).filter((id): id is string => id !== undefined);
      if (!anchorId) capture();
      save();
    };
    const schedule = () => { if (!scheduled) scheduled = requestAnimationFrame(restore); };
    const mark = () => { glide.cancel(); motion?.cancel(); previousEdge = edge; user = true; clearTimeout(userTimer); userTimer = window.setTimeout(() => { user = false; }, 500); };
    const scroll = () => {
      if (!user) {
        if (!following) schedule();
        return;
      }
      following = Math.abs(node.scrollTop - getLatestScrollTop(direction, node.scrollHeight, node.clientHeight)) <= 4;
      capture();
      save();
    };
    const end = () => { user = false; };
    const wheel = (event: WheelEvent) => {
      mark();
      if (node.scrollHeight > node.clientHeight + 1 && (direction === "top" ? event.deltaY > 0 : event.deltaY < 0)) following = false;
      else if ((direction === "top" ? event.deltaY < 0 : event.deltaY > 0) && Math.abs(node.scrollTop - getLatestScrollTop(direction, node.scrollHeight, node.clientHeight)) <= 4) {
        following = true;
        capture();
        save();
        user = false;
        clearTimeout(userTimer);
      }
    };
    node.addEventListener("wheel", wheel, { passive: true });
    node.addEventListener("touchstart", mark, { passive: true });
    node.addEventListener("pointerdown", mark);
    const keyboard = (event: KeyboardEvent) => {
      if (!node.contains(node.ownerDocument.activeElement)) return;
      mark();
      if (event.key === (direction === "top" ? "Home" : "End")) following = true;
    };
    node.ownerDocument.addEventListener("keydown", keyboard, true);
    node.addEventListener("scroll", scroll);
    node.addEventListener("scrollend", end);
    const previousStyle = node.ownerDocument.createElement("div").style;
    const mutations = new MutationObserver(records => {
      if (records.some(record => record.type === "childList" || record.attributeName?.endsWith("event-id"))) {
        const added = observeRows(rows());
        // 新行的首次尺寸通知发生在布局完成后、绘制前。自动跟随无需再在帧初读取高度。
        if ((items || direction === "top") && following && edge !== previousEdge) { cancelAnimationFrame(scheduled); restore(); return; }
        if (added && following && offscreen) return;
      }
      const needsLayout = records.some(record => {
        if (!following || record.type !== "attributes" || record.attributeName !== "style") return true;
        const currentStyle = (record.target as HTMLElement).style;
        if (!currentStyle) return true;
        previousStyle.cssText = record.oldValue ?? "";
        const properties = new Set([...Array.from(previousStyle), ...Array.from(currentStyle)]);
        return [...properties].some(property => !visualOnlyStyleProperties.has(property)
          && (previousStyle.getPropertyValue(property) !== currentStyle.getPropertyValue(property)
            || previousStyle.getPropertyPriority(property) !== currentStyle.getPropertyPriority(property)));
      });
      if (needsLayout) schedule();
    });
    mutations.observe(node, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ["style", "data-event-id", "data-compatible-event-id"] });
    const resize = new ResizeObserver(() => {
      if (!following || !offscreen) return schedule();
      cancelAnimationFrame(scheduled);
      restore();
    });
    resize.observe(node);
    observeRows(rows());
    restore();
    return () => {
      if (!node.isConnected) previousIds = [];
      save();
      glide.cancel(); motion?.cancel();
      node.removeEventListener("touchstart", mark);
      cancelAnimationFrame(scheduled); clearTimeout(userTimer); mutations.disconnect(); resize.disconnect();
      visibility?.disconnect();
      offscreen?.clear();
      node.removeEventListener("wheel", wheel); node.removeEventListener("pointerdown", mark);
      node.ownerDocument.removeEventListener("keydown", keyboard, true); node.removeEventListener("scroll", scroll); node.removeEventListener("scrollend", end);
    };
  }, [node, direction, enabled, resetKey, offscreen, dynamic]);
}
