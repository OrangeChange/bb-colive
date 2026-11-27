import { collapsedMarginOverlap } from '../laplace/sharedFeedLayout.ts';

/** 按来源正常文档流测量卡片，保留相邻外边距折叠。 */
export function measureBlcSharedRow(element: Element): number {
  const scale = Number(element.closest('[data-feed-coordinate-scale]')?.getAttribute('data-feed-coordinate-scale')) || 1;
  const height = element.getBoundingClientRect().height / scale;
  const card = element.querySelector<HTMLElement>('.blc-source-slot > *');
  if (!card || !height || Number(element.getAttribute('data-index')) === Number(element.getAttribute('data-list-count')) - 1) return height;
  const next = element.nextElementSibling?.querySelector<HTMLElement>('.blc-source-slot > *');
  const style = getComputedStyle(card), nextStyle = next ? getComputedStyle(next) : element.nextElementSibling ? getComputedStyle(element.nextElementSibling) : style;
  const zoom = Number(getComputedStyle(element.querySelector('.event-row-slot-content')!).zoom) || 1;
  return Math.max(0, height - collapsedMarginOverlap(parseFloat(style.marginBottom) || 0, parseFloat(nextStyle.marginTop) || 0) * zoom);
}
