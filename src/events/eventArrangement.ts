import type { EventAnimationPreset, EventDisplayPreferences } from "../eventDisplaySettings.ts";

export type Rect = { x: number; y: number; width: number; height: number };
export type EventArrangement = {
  mode: "list" | "random";
  animation: "follow" | EventAnimationPreset;
  seconds: number;
  limit: number;
  maxWidth?: number;
  reserve: "none" | "center" | "left" | "right" | "custom";
  percent: number;
  region: Rect;
};

export const defaultArrangement = {
  mode: "list", animation: "follow", seconds: 10, limit: 30, maxWidth: 400,
  reserve: "center", percent: 24, region: { x: 38, y: 20, width: 24, height: 80 },
} satisfies EventArrangement;

export function motionPreset(display: EventDisplayPreferences, layout: EventArrangement) {
  if (display.eventAnimationDurationMs === 0) return "none";
  return layout.animation === "follow" ? display.eventAnimationPreset : layout.animation;
}

export function outputDisplay<T extends EventDisplayPreferences>(display: T, layout?: EventArrangement): T {
  if (layout?.mode !== "random") return display;
  const preset = motionPreset(display, layout);
  return {
    ...display,
    eventAnimationPreset: preset === "lift" ? "fade" : preset,
  };
}

// 窄屏不强行拆成两列。
export function reservedArea(layout: EventArrangement, width: number, height: number, font: number): Rect | undefined {
  const { reserve, percent, region } = layout;
  if (reserve === "none") return;
  if (reserve === "custom") return {
    x: width * region.x / 100, y: height * region.y / 100,
    width: width * region.width / 100, height: height * region.height / 100,
  };
  const gap = width * percent / 100;
  if (reserve === "center" && (width - gap) / 2 < font * 18) return;
  return { x: reserve === "left" ? 0 : (width - gap) / (reserve === "center" ? 2 : 1), y: 0, width: gap, height };
}

export function intersects(a: Rect, b: Rect, gap = 0) {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}

// 占用区域包含整段上浮路径。先保留原位，再随机落点，最后尝试贴边的空位。
export function placeEvent(frame: Rect, width: number, height: number, occupied: Rect[], gap: number, old?: Rect) {
  const right = frame.x + frame.width - width;
  const bottom = frame.y + frame.height - height;
  if (right < frame.x || bottom < frame.y) return;
  function fits(x: number, y: number) {
    const box = { x, y, width, height };
    if (x >= frame.x && y >= frame.y && x <= right && y <= bottom &&
        !occupied.some(other => intersects(box, other, gap))) return box;
  }
  if (old) {
    const same = fits(old.x, old.y);
    if (same) return same;
  }
  for (let i = 0; i < 40; i++) {
    const box = fits(frame.x + Math.random() * (right - frame.x), frame.y + Math.random() * (bottom - frame.y));
    if (box) return box;
  }
  const leftToRight = [...occupied].sort((a, b) => a.x - b.x);
  for (const y of [frame.y, bottom, ...occupied.map(b => b.y + b.height + gap)]) {
    if (y > bottom) continue;
    let x = frame.x;
    for (const other of leftToRight) {
      if (intersects({ x, y, width, height }, other, gap)) x = other.x + other.width + gap;
      if (x > right) break;
    }
    if (x <= right) return { x, y, width, height };
  }
}
