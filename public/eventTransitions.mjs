const entered = new WeakSet();

/** Detect finite theme motion without treating ambient loops or exits as entry. */
export function hasThemeEntryMotion(row) {
  const view = row.ownerDocument.defaultView;
  return row.getAnimations({ subtree: true }).some(animation => {
    const effect = animation.effect;
    if (!(animation instanceof view.CSSAnimation) || !(effect instanceof view.KeyframeEffect) || effect.pseudoElement || effect.getTiming().iterations === Infinity || !(Number(effect.getTiming().duration) > 0)) return false;
    const frames = effect.getKeyframes(), end = frames[frames.length - 1];
    return !(end && (end.opacity !== undefined && Number(end.opacity) <= 0 || end.visibility === 'hidden' || end.visibility === 'collapse' || end.display === 'none'));
  });
}

/** Keep native theme keyframes while cancelling only the software row entry. */
export function prioritizeNativeThemeEntry(row) {
  if (!hasThemeEntryMotion(row)) return;
  const view = row.ownerDocument.defaultView;
  for (const animation of row.getAnimations()) {
    if (animation instanceof view.CSSTransition && animation.effect?.target === row && ['opacity', 'transform'].includes(animation.transitionProperty)) animation.cancel();
  }
}

/** Host event motion composes with source layout transforms. */
export function applyEventTransition(node, animation, removing = false) {
  const themeEntry = !removing && animation?.preset !== "none" && (animation?.durationMs ?? 0) > 0 && animation?.preferThemeAnimation === true && hasThemeEntryMotion(node);
  const preset = !themeEntry && (animation?.durationMs ?? 0) > 0 ? animation.preset : 'none';
  node.dataset.eventMotion = preset;
  node.dataset.eventMotionRemoving = String(removing);
  node.style.setProperty('--event-motion-duration', `${Math.max(0, animation?.durationMs ?? 0)}ms`);
  if (preset === 'none') delete node.dataset.eventMotionEntering;
  if (entered.has(node)) return;
  entered.add(node);
  const view = node.ownerDocument.defaultView;
  const doc = node.ownerDocument;
  if (preset === 'none' || removing || doc.visibilityState === 'hidden' || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  node.dataset.eventMotionEntering = '';
  let frame;
  const onVisibility = () => {
    if (doc.visibilityState !== 'hidden') return;
    view.cancelAnimationFrame(frame);
    node.dataset.eventMotion = 'none';
    delete node.dataset.eventMotionEntering;
    doc.removeEventListener('visibilitychange', onVisibility);
  };
  doc.addEventListener('visibilitychange', onVisibility);
  frame = view.requestAnimationFrame(() => {
    view.getComputedStyle(node).opacity;
    frame = view.requestAnimationFrame(() => {
    view.getComputedStyle(node).opacity;
      delete node.dataset.eventMotionEntering;
      doc.removeEventListener('visibilitychange', onVisibility);
    });
  });
}

export const EVENT_TRANSITION_CSS = `
[data-event-motion]:not([data-event-motion="none"]){transition-property:opacity,translate,scale;transition-duration:var(--event-motion-duration,0ms);transition-timing-function:ease-out}
[data-event-motion][data-event-motion-entering]{transition:none}
[data-event-motion-entering],[data-event-motion-removing="true"]{opacity:0}
[data-event-motion-entering][data-event-motion="lift"]{translate:0 6px}
[data-event-motion-entering][data-event-motion="scale"]{scale:.985}
[data-event-motion-entering][data-event-motion="slide"]{translate:-12px 0}
[data-event-motion-removing="true"]{pointer-events:none;transition-timing-function:ease-in}
[data-event-motion-removing="true"][data-event-motion="lift"]{translate:0 -4px}
[data-event-motion-removing="true"][data-event-motion="scale"]{scale:.985}
[data-event-motion-removing="true"][data-event-motion="slide"]{translate:12px 0}
[data-event-motion-removing="true"][data-event-motion="none"]{visibility:hidden}
@media(prefers-reduced-motion:reduce){[data-event-motion]:not([data-event-motion="none"]){transition:none!important;translate:none!important;scale:none!important}}
`;
