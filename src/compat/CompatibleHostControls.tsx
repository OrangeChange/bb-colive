import { createContext, useContext, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const HostControlsContext = createContext<HTMLElement | null>(null);

/** 控件留在软件文档中，插槽只负责沿用事件行和分区的坐标。 */
export function CompatibleHostControlsProvider({ host, children }: { host: HTMLElement | null; children: ReactNode }) {
  useLayoutEffect(() => {
    if (!host) return;
    const root = host.shadowRoot!;
    const sheet = new CSSStyleSheet();
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    let previous = '';
    const update = () => {
      const computed = host.ownerDocument.defaultView!.getComputedStyle(host.parentElement ?? host);
      const style = host.ownerDocument.createElement('div').style;
      style.cssText = 'all:initial;display:contents';
      for (const property of ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'word-spacing', 'color', 'direction', 'color-scheme']) {
        style.setProperty(property, computed.getPropertyValue(property));
      }
      for (const property of computed) if (property.startsWith('--') && !/^--(?:tw-|laplace-|blc-)/.test(property)) style.setProperty(property, computed.getPropertyValue(property));
      if (host.style.getPropertyValue('--event-font-size')) style.setProperty('--event-font-size', host.style.getPropertyValue('--event-font-size'));
      if (previous !== style.cssText) { previous = style.cssText; sheet.replaceSync(`:host slot[data-compatible-host-slot]{${previous}}`); }
    };
    update();
    const observer = new MutationObserver(update);
    for (let node: HTMLElement | null = host; node; node = node.parentElement) observer.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => { observer.disconnect(); root.adoptedStyleSheets = root.adoptedStyleSheets.filter(value => value !== sheet); };
  }, [host]);
  return <HostControlsContext.Provider value={host}>{children}</HostControlsContext.Provider>;
}

export function CompatibleHostControls({ children, row = false }: { children: ReactNode; row?: boolean }) {
  const context = useContext(HostControlsContext);
  const name = `host-controls-${useId()}`;
  const slot = useRef<HTMLSlotElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const source = slot.current?.parentElement, target = controls.current;
    if (!row || !context || !source || !target) return;
    let hovered = false, focused = false;
    const update = () => { target.dataset.sourceHovered = hovered || focused ? 'true' : 'false'; };
    const enter = () => { hovered = true; update(); };
    const leave = () => { hovered = false; update(); };
    const focus = () => { focused = true; update(); };
    const blur = (event: FocusEvent) => { focused = event.relatedTarget instanceof Node && (target.contains(event.relatedTarget) || source.contains(event.relatedTarget)); update(); };
    source.addEventListener('pointerenter', enter); source.addEventListener('pointerleave', leave);
    source.addEventListener('focusin', focus); source.addEventListener('focusout', blur);
    return () => { source.removeEventListener('pointerenter', enter); source.removeEventListener('pointerleave', leave); source.removeEventListener('focusin', focus); source.removeEventListener('focusout', blur); };
  }, [context, row]);
  if (!context) return children;
  return <>
    <slot ref={slot} name={name} data-compatible-host-slot="" />
    {createPortal(<div ref={controls} slot={name} data-compatible-host-controls={row ? 'row' : 'navigation'}
      className={row ? 'compatible-event-row-menu event-row-with-menu' : undefined}
      style={row ? { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10 } : { display: 'contents' }}>
      {children}
    </div>, context)}
  </>;
}
