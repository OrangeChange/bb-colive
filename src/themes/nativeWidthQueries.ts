import postcss from 'postcss';
export function compileNativeWidthQueries(css: string): string {
  const root = postcss.parse(css);
  root.walkDecls('container-type', declaration => {
    if (declaration.value === 'inline-size' && declaration.parent?.type === 'rule' && /\.event-area\b|\.event-row-slot-content\b/.test((declaration.parent as import('postcss').Rule).selector)) declaration.remove();
  });
  root.walkAtRules('container', rule => {
    const match = rule.params.match(/^native-events\s+\(max-width:\s*(20|6)em\)$/);
    if (match) rule.params = `native-events style(--native-small-${match[1]}: 1)`;
  });
  return root.toString();
}
export function nativeWidthState(width: number, fontSize: number) {
  return { width: `${width}px`, small20: width <= fontSize * 20 ? '1' : '0', small6: width <= fontSize * 6 ? '1' : '0' };
}
export function observeNativeWidths(root: HTMLElement | ShadowRoot) {
  const observed = new Set<HTMLElement>();
  const update = (element: HTMLElement, state: ReturnType<typeof nativeWidthState>) => {
    for (const [key, value] of [['--native-width', state.width], ['--native-small-20', state.small20], ['--native-small-6', state.small6]]) {
      if (element.style.getPropertyValue(key) !== value) element.style.setProperty(key, value);
    }
  };
  const resize = new ResizeObserver(entries => {
    const measured = entries.map(entry => ({
      element: entry.target as HTMLElement,
      state: nativeWidthState(entry.contentRect.width, parseFloat(entry.target.ownerDocument.defaultView!.getComputedStyle(entry.target).fontSize) || 16),
    }));
    for (const {element, state} of measured) update(element, state);
  });
  const refresh = () => {
    const elements = [...root.querySelectorAll<HTMLElement>('.theme-surface.event-area,.theme-surface .event-area,.theme-surface .event-row-slot-content')];
    if (root.nodeType === 1 && (root as HTMLElement).matches('.theme-surface.event-area')) elements.unshift(root as HTMLElement);
    const current = new Set(elements);
    for (const element of observed) if (!current.has(element)) { resize.unobserve(element); observed.delete(element); }
    for (const element of current) if (!observed.has(element)) { observed.add(element); resize.observe(element); }
  };
  const mutations = new MutationObserver(refresh);
  mutations.observe(root, { childList: true, subtree: true });
  refresh();
  return () => { mutations.disconnect(); resize.disconnect(); };
}
