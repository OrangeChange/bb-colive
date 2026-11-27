export function collapsedMarginOverlap(bottom: number, top: number): number {
  return bottom + top - (Math.max(0, bottom, top) + Math.min(0, bottom, top));
}

/** 绝对定位的公共行槽位保留源事件正常文档流的外边距折叠。 */
export function measureSharedFeedRow(element: Element): number {
  const viewport = element.closest('.laplace-viewport');
  const scale = viewport ? Number(viewport.getAttribute('data-feed-coordinate-scale')) || 1 : 1;
  const height = element.getBoundingClientRect().height / scale;
  const event = element.querySelector<HTMLElement>('.compatible-event-interaction-host > .event[data-flip-id]');
  if (!event || !height) return height;
  const index = Number(element.getAttribute('data-index')), count = Number(element.getAttribute('data-list-count'));
  if (index === count - 1) return height;
  const next = element.nextElementSibling?.querySelector<HTMLElement>('.compatible-event-interaction-host > .event[data-flip-id]');
  const style = getComputedStyle(event), nextStyle = next ? getComputedStyle(next) : style;
  const zoom = Number(getComputedStyle(element.querySelector('.event-row-slot-content')!).zoom) || 1;
  const overlap = collapsedMarginOverlap(parseFloat(style.marginBottom) || 0, parseFloat(nextStyle.marginTop) || 0);
  return Math.max(0, height - overlap * zoom);
}
