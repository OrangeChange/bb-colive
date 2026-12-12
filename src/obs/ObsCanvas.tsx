import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Rect } from "../events/eventArrangement.ts";
import type { CanvasSize } from "./obsCanvasSize.ts";
import "./obsCanvas.css";

function RegionOverlay({ region, onChange }: { region: Rect; onChange?: (rect: Rect) => void }) {
  const drag = useRef<{ x: number; y: number; start: Rect; mode: string } | null>(null);
  const clamp = (n: number, max = 100) => Math.max(0, Math.min(n, max));
  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp(Math.round((event.clientX - box.left) * 100 / box.width)),
      y: clamp(Math.round((event.clientY - box.top) * 100 / box.height)),
    };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!onChange || !drag.current) return;
    const { x, y, start, mode } = drag.current;
    const pos = point(event);
    if (mode === "move") {
      onChange({ ...start, x: clamp(start.x + pos.x - x, 100 - start.width), y: clamp(start.y + pos.y - y, 100 - start.height) });
    } else if (mode === "resize") {
      onChange({ ...start, width: Math.max(5, clamp(start.width + pos.x - x, 100 - start.x)),
        height: Math.max(5, clamp(start.height + pos.y - y, 100 - start.y)) });
    } else {
      const width = Math.abs(pos.x - x), height = Math.abs(pos.y - y);
      if (width >= 5 && height >= 5) onChange({ x: Math.min(x, pos.x), y: Math.min(y, pos.y), width, height });
    }
  }
  return <div className="obs-region-overlay" data-editable={!!onChange}
    onPointerDown={event => {
      if (!onChange || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { ...point(event), start: region, mode: (event.target as HTMLElement).dataset.handle ?? "draw" };
    }}
    onPointerMove={move} onPointerUp={move} onLostPointerCapture={() => { drag.current = null; }}>
    <div data-handle="move" style={{ left: region.x + "%", top: region.y + "%", width: region.width + "%", height: region.height + "%" }}>
      {onChange && <span data-handle="resize" />}
    </div>
  </div>;
}

// 保持浏览器源的逻辑尺寸，拖动窗口时只改变外层缩放。
export function ObsCanvas({ size, reference, region, onRegionChange, children }: {
  size: CanvasSize; reference?: string; region?: Rect; onRegionChange?: (rect: Rect) => void; children: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const { width, height } = size;
  useLayoutEffect(() => {
    const node = stage.current!;
    const fit = () => setScale(Math.min(node.clientWidth / width, node.clientHeight / height));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height]);
  return <div className="obs-canvas-stage" ref={stage}>
    <div className="obs-canvas-frame" style={{ width: width * scale, height: height * scale }}>
      {reference && <img className="obs-reference-image" src={reference} alt="" />}
      <div className="obs-preview-canvas" style={{ width, height, transform: "scale(" + scale + ")" }}>
        {children}
      </div>
      {region && <RegionOverlay region={region} onChange={onRegionChange} />}
    </div>
  </div>;
}
