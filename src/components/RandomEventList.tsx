import { applyEventTransition } from "../../public/eventTransitions.mjs";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { EventDisplayPreferences } from "../eventDisplaySettings.ts";
import { defaultArrangement, motionPreset, placeEvent, reservedArea, type EventArrangement, type Rect } from "../events/eventArrangement.ts";

type Entry = {
  node: HTMLElement;
  box?: Rect;
  start?: number;
  end?: number;
  exiting?: boolean;
  expired?: boolean;
  movement?: Animation;
  rise?: number;
  waitUntil: number;
  random: number;
};

// 只淘汰等候中的事件。先舍弃最早的普通事件，再按到达顺序让付费事件补位。
function queue(rows: Entry[], limit: number) {
  const paid = rows.filter(row => row.node.hasAttribute("data-event-paid"));
  const regular = rows.filter(row => !row.node.hasAttribute("data-event-paid"));
  const dropPaid = Math.max(0, paid.length - limit);
  const dropRegular = Math.max(0, rows.length - limit);
  for (const item of [...regular.slice(0, dropRegular), ...paid.slice(0, dropPaid)]) item.expired = true;
  return [...paid.slice(dropPaid), ...regular.slice(dropRegular)];
}

type Props = {
  layout: EventArrangement;
  display: EventDisplayPreferences;
  font: number;
  displayScale?: number;
  children: ReactNode;
  className?: string;
  preview?: "static" | "design" | "simulation";
  playing?: boolean;
  speed?: number;
};

export function RandomEventList({ layout, display, font, displayScale = 1, children, className = "", preview, playing = true, speed = 1 }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const entries = useRef(new Map<HTMLElement, Entry>());
  const clock = useRef(0);
  const refresh = useRef<(() => void) | null>(null);
  const still = preview === "static" || preview === "design";
  const rate = still || !playing ? 0 : speed;
  const preset = motionPreset(display, layout);
  const transition = { preset: preset === "lift" ? "fade" as const : preset, durationMs: display.eventAnimationDurationMs, preferThemeAnimation: display.preferThemeAnimation };
  const exit = preset === "none" ? 0 : display.eventAnimationDurationMs;

  useLayoutEffect(() => {
    const root = list.current!;
    const items = entries.current;
    const reduce = root.ownerDocument.defaultView!.matchMedia("(prefers-reduced-motion: reduce)");
    let tick = performance.now();
    let timer: ReturnType<typeof setTimeout>;
    const advance = () => {
      const time = performance.now();
      clock.current += (time - tick) * rate;
      tick = time;
      return clock.current;
    };
    const now = advance();
    for (const [node, entry] of items) {
      if (node.parentNode !== root) {
        entry.movement?.cancel();
        items.delete(node);
      }
    }
    for (const node of Array.from(root.children) as HTMLElement[]) {
      if (!node.dataset.eventId || items.has(node)) continue;
      const age = preview ? 0 : Math.max(0, Date.now() - Number(node.dataset.eventReceivedAt || Date.now()));
      const random = Number(node.style.getPropertyValue("--event-random"));
      const remaining = layout.seconds * 1000 - age;
      items.set(node, { node, random, waitUntil: now + (remaining > 0 ? remaining + layout.seconds * 500 : 0) });
    }
    const observer = new ResizeObserver(arrange);
    observer.observe(root);
    reduce.addEventListener("change", arrange);

    function hide(item: Entry) {
      observer.unobserve(item.node);
      if (item.node.firstElementChild) observer.unobserve(item.node.firstElementChild);
      item.node.style.display = "none";
      item.movement?.cancel();
      item.movement = undefined;
      item.box = undefined;
    }

    function retire(item: Entry) {
      item.expired = true;
      hide(item);
    }

    function startExit(item: Entry) {
      if (!exit || reduce.matches) return retire(item);
      item.exiting = true;
      item.node.classList.add("display-window-event-removing");
      // 只等整行退场，装饰动画和持续上浮不占用下一个位置。
      const row = item.node.firstElementChild;
      if (row instanceof HTMLElement && row.classList.contains("compatible-event-interaction-host")) applyEventTransition(row, transition, true);
      const animations = row?.getAnimations().filter(animation => {
        const effect = animation.effect as KeyframeEffect;
        return !effect.pseudoElement && Number.isFinite(effect.getComputedTiming().endTime);
      });
      if (!animations?.length) return retire(item);
      Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
        if (items.get(item.node) !== item || !refresh.current) return;
        retire(item);
        refresh.current();
      });
    }

    function arrange() {
      clearTimeout(timer);
      const time = advance();
      const width = root.clientWidth, height = root.clientHeight;
      if (!width || !height) return;
      const gap = Math.ceil(font * 0.75);
      const inset = Math.min(font, Math.round(width * 0.035));
      const frame = { x: inset, y: inset, width: width - inset * 2, height: height - inset * 2 };
      const reserve = reservedArea(layout, width, height, font);
      const occupied = reserve ? [reserve] : [];
      const side = reserve ? Math.max(reserve.x, width - reserve.x - reserve.width) - gap - inset : frame.width;
      // 最大宽度以 OBS 画布像素为准，显示缩放只改变内容大小。
      const limit = (layout.maxWidth ?? defaultArrangement.maxWidth) / displayScale;
      const available = reserve && (reserve.height === height || side >= font * 8) ? Math.max(0, side) : frame.width;
      const maxWidth = Math.floor(Math.min(frame.width, available, limit));
      const active: Entry[] = [], waiting: Entry[] = [];
      let next = Infinity;
      for (const item of items.values()) {
        if (item.expired) continue;
        if (item.box) active.push(item);
        else if (time >= (item.end ?? item.waitUntil)) retire(item);
        else waiting.push(item);
      }
      const slots = Math.max(0, layout.limit - active.length);
      const backlog = still ? waiting : queue(waiting, slots + layout.limit);
      for (const item of waiting) if (item.expired) hide(item);
      const candidates = [...active, ...backlog];
      const queued: Entry[] = [];
      for (const { node } of candidates) {
        Object.assign(node.style, { display: "block", position: "absolute", width: maxWidth + "px" });
      }
      // 槽位是容器查询的宽度基准，先用可用宽度排版，再按主题实际内容收窄。
      const widths = candidates.map(({ node }) => {
        const row = node.firstElementChild as HTMLElement | null;
        if (!row) return 0;
        const style = getComputedStyle(row);
        return Math.min(maxWidth, Math.ceil((parseFloat(style.width) || row.offsetWidth) + parseFloat(style.marginLeft) + parseFloat(style.marginRight)));
      });
      candidates.forEach(({ node }, index) => node.style.width = widths[index] + "px");
      let count = 0;
      for (const item of candidates) {
        const { node, random } = item;
        // 用排版尺寸占位，避免滑动和缩放产生的临时溢出挤掉整条事件。
        const w = node.offsetWidth;
        const h = node.offsetHeight;
        const rise = preset === "lift" && !reduce.matches && !still ? Math.round(height * (0.045 + random * 0.04)) : 0;
        const box = count < layout.limit && w && h
          ? placeEvent(frame, w, h + rise, occupied, gap, item.box) : undefined;
        if (!box) {
          hide(item);
          queued.push(item);
          next = Math.min(next, item.end ?? item.waitUntil);
          continue;
        }
        occupied.push(box);
        count++;
        observer.observe(node);
        if (node.firstElementChild) observer.observe(node.firstElementChild);
        item.box = box;
        const row = node.firstElementChild;
        if (!still && item.start === undefined && row instanceof HTMLElement && row.classList.contains("compatible-event-interaction-host")) applyEventTransition(row, transition);
        item.start ??= time;
        item.end ??= time + layout.seconds * 1000 * (0.9 + random * 0.2);
        const duration = item.end - item.start;
        const fadeAt = item.end - Math.min(exit, duration / 2);
        const style = node.style;
        style.setProperty("--event-random-x", box.x + "px");
        style.setProperty("--event-random-y", box.y + rise + "px");
        style.setProperty("--event-duration", duration + "ms");
        style.setProperty("--event-rise", -rise + "px");
        style.left = "var(--event-random-x)";
        style.top = "var(--event-random-y)";
        if (item.rise !== rise || (rise && !item.movement)) {
          item.movement?.cancel();
          item.rise = rise;
          item.movement = rise ? node.animate([{ translate: "0 0" }, { translate: "0 " + -rise + "px" }], { duration, fill: "both" }) : undefined;
          if (item.movement) item.movement.currentTime = time - item.start;
        }
        if (item.movement && item.movement.playbackRate !== rate) item.movement.playbackRate = rate;
        if (item.exiting) continue;
        if (time >= fadeAt) {
          startExit(item);
          if (item.expired) next = time;
        } else next = Math.min(next, fadeAt);
      }
      if (preview === "simulation") {
        for (const animation of root.getAnimations({ subtree: true })) {
          if (animation.playbackRate !== rate) animation.playbackRate = rate;
        }
      }
      if (!still && queued.length > layout.limit) queue(queued, layout.limit);
      if (rate && Number.isFinite(next)) timer = setTimeout(arrange, Math.ceil((next - time) / rate));
    }
    refresh.current = arrange;
    arrange();
    return () => {
      refresh.current = null;
      advance();
      clearTimeout(timer);
      observer.disconnect();
      reduce.removeEventListener("change", arrange);
    };
  }, [children, layout, font, displayScale, rate, preset, exit, preview, still, display.preferThemeAnimation]);

  return <div ref={list} className={"event-list random-event-list " + className}
    data-native-list="" style={{ position: "relative", overflow: "clip", height: "100%", minHeight: 0, flex: 1 }}>
    {children}
  </div>;
}
