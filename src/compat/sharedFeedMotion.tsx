import { EVENT_TRANSITION_CSS, applyEventTransition } from '../../public/eventTransitions.mjs';
import { hasLaplaceThemeEntryMotion } from './laplace/renderer/entryMotion';

export interface SharedRowAnimation { preset: 'none' | 'fade' | 'lift' | 'scale' | 'slide'; durationMs: number; preferThemeAnimation?: boolean }

export function attachSharedRowMotion(host: HTMLElement, animation: SharedRowAnimation, isPresent: () => boolean) {
  const row = host.querySelector<HTMLElement>(':scope > .event, :scope > .blc-source-slot > *');
  const slot = host.closest<HTMLElement>('.event-row-slot'), area = host.closest<HTMLElement>('.event-area');
  if (!row || !slot || !area) return () => {};
  if (!area.querySelector('style[data-shared-feed-motion]')) {
    const sheet = host.ownerDocument.createElement('style'); sheet.dataset.sharedFeedMotion = ''; sheet.textContent = EVENT_TRANSITION_CSS; area.append(sheet);
  }
  const themeMotion = animation.preferThemeAnimation && hasLaplaceThemeEntryMotion(row);
  applyEventTransition(row, themeMotion ? { preset: 'none', durationMs: 0 } : animation);
  return () => {
    if (isPresent() || animation.preset === 'none' || animation.durationMs <= 0 || !slot.isConnected || !area.isConnected) return;
    const view = host.ownerDocument.defaultView!;
    if (view.matchMedia('(prefers-reduced-motion: reduce)').matches || host.ownerDocument.visibilityState === 'hidden') return;
    const bounds = slot.getBoundingClientRect(), viewport = area.getBoundingClientRect();
    if (bounds.bottom <= viewport.top || bounds.top >= viewport.bottom) return;
    const parent = slot.parentElement!;
    const ghost = slot.cloneNode(true) as HTMLElement;
    ghost.dataset.sharedFeedExit = ''; ghost.inert = true; ghost.setAttribute('aria-hidden', 'true');
    ghost.querySelectorAll('.event-row-actions,[role="menu"],.fan-medal-profile').forEach(node => node.remove());
    ghost.removeAttribute('data-event-id');
    ghost.querySelectorAll('[data-event-id]').forEach(node => node.removeAttribute('data-event-id'));
    parent.append(ghost);
    const card = ghost.querySelector<HTMLElement>('.compatible-event-interaction-host > .event, .blc-source-slot > *');
    if (!card) { ghost.remove(); return; }
    view.getComputedStyle(card).opacity;
    applyEventTransition(card, animation, true);
    const timer = view.setTimeout(() => ghost.remove(), animation.durationMs + 100);
    card.addEventListener('transitionend', event => { if (event.target === card && event.propertyName === 'opacity') { view.clearTimeout(timer); ghost.remove(); } });
  };
}

