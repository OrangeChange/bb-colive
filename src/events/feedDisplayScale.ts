export function normalizeEventDisplayScale(value: number): number {
  return Number.isFinite(value) ? Math.max(0.5, Math.min(3, value)) : 1;
}

export function estimateScaledEventRow({ baseSize, spacing, scale }: { baseSize: number; spacing: number; scale: number }): number {
  return (baseSize + spacing) * normalizeEventDisplayScale(scale);
}

export function measureScaledEventRow(element: Element, entry?: ResizeObserverEntry): number {
  // 缩放在槽位的子元素上，外层 borderBox 已包含内容缩放和事件间距。
  return entry?.borderBoxSize?.[0]?.blockSize ?? element.getBoundingClientRect().height;
}

export function feedCoordinateScale(element: Element): number {
  return Number(element.closest('[data-feed-coordinate-scale]')?.getAttribute('data-feed-coordinate-scale')) || 1;
}
