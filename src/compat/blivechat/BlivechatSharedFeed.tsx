import { CompatibleFrameStatus } from '../../components/CompatibleFrameStatus';
import { CompatibleHostControlsProvider } from '../CompatibleHostControls';
import { uiText } from '../../i18n';
import { createSharedFeedPreparation, type SharedFeedPreparation } from '../sharedFeedPreparation';
import { useSharedFeedPreparation } from '../useSharedFeedPreparation';
import { createContext, createElement, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import appCss from '../../App.css?inline';
import { compileBlcSharedFeedCss } from './sharedFeedCss';
import { sharedFeedPositionTokens } from '../laplace/sharedFeedCss';
import { expandSharedFeedImports } from '../laplace/sharedFeedTheme';
import { loadRemoteCss } from '../laplace/styleLoader';
import { isTauri } from '@tauri-apps/api/core';
import { resolvePublishedBlivechatRender, type PublishedBlivechatTarget } from './runtime';
import { BlivechatProjectionView } from './RendererHost';
import { projectBlivechatSharedEvent } from './sharedFeedProjection';
import sourceDocumentCss from '../../../public/blivechat/renderer-layered.css?raw';
import type { CompatibleEventRenderWithRoot } from '../CompatibleEventRenderer';
import type { DanmakuEvent } from '../../protocol/types';
import { COMPATIBLE_RECALL_CSS, reconcileCompatibleRecall } from '../../../public/compatibleEventStatus.mjs';
import { useVoiceSettings } from '../../voice/voiceSettings';
import { projectCompatibleDisplayNames } from '../compatibleDisplayNames';
import type { UserNicknames } from '../../userNicknames';
import type { CompatibleEventRenderContext } from '../CompatibleEventRenderer';
import { measureBlcSharedRow } from './sharedFeedLayout';
import { BlcSharedNativePartition } from './BlcSharedNativeFallback';

export const BlcNicknameContext = createContext<UserNicknames>({});

type Theme = ReturnType<typeof compileBlcSharedFeedCss>;
const sheets = new Map<string, { sheet: CSSStyleSheet; users: number }>();
const fonts = new WeakMap<Document, Map<string, { node: HTMLStyleElement; users: number }>>();
const layerOrder = '@layer theme,utilities,base,yt,default,config,custom;';
const structure = `:host{display:block;width:100%;height:100%;min-height:0;--blc-rem:16px}
@layer base{:host{font-size:16px;line-height:normal;font-weight:400;font-style:normal;letter-spacing:normal;word-spacing:normal}}
@layer base{:where(.blc-source-slot,.blc-source-slot *,.blc-source-slot *::before,.blc-source-slot *::after){box-sizing:content-box}}
.blc-viewport{width:100%;height:100%;min-height:0;position:relative;container:blc-viewport/size}
.blc-body,#app,yt-live-chat-renderer,yt-live-chat-item-list-renderer,#item-scroller,#item-offset,#items,#chat-items{height:100%;min-height:0;width:100%;box-sizing:border-box}
.blc-body{margin:0;background:transparent}yt-live-chat-renderer,yt-live-chat-item-list-renderer{display:block}
#item-scroller,#item-offset,#items,#chat-items{position:relative!important;inset:auto!important;transform:none!important;overflow:visible!important;flex:none!important}
@layer base{#app #item-scroller,#app #item-offset,#app #items,#app #chat-items{height:100%!important}}
.event-area{padding:0!important;scrollbar-width:var(--blc-source-scrollbar-width,thin);scrollbar-color:transparent transparent}:host([data-blc-shared-feed="blivechat-open"]) .event-area{scrollbar-width:thin}.event-row-slot-content{display:flow-root;margin:0!important;padding:0!important}.compatible-event-interaction-host{display:flow-root}
.feed-virtual-viewport{min-height:100%}.event-row-slot{overflow:visible;contain:layout}button,input,select{font:inherit;color:inherit}
${COMPATIBLE_RECALL_CSS}`;

function retainSheet(css: string) {
  let entry = sheets.get(css);
  if (!entry) { const sheet = new CSSStyleSheet(); sheet.replaceSync(css); entry = { sheet, users: 0 }; sheets.set(css, entry); }
  entry.users++;
  return { sheet: entry.sheet, release() { if (--entry.users === 0) sheets.delete(css); } };
}

function retainFonts(document: Document, css: string) {
  if (!css) return () => {};
  let registry = fonts.get(document);
  if (!registry) { registry = new Map(); fonts.set(document, registry); }
  let entry = registry.get(css);
  if (!entry) { const node = document.createElement('style'); node.dataset.blcSharedFonts = ''; node.textContent = css; document.head.append(node); entry = { node, users: 0 }; registry.set(css, entry); }
  entry.users++;
  return () => { if (--entry.users === 0) { entry.node.remove(); registry.delete(css); } };
}

export function BlcSharedBoundary({ children, userNicknames, showTimestamp, theme, preparation, mode, padding, scale, nativeOnly = false }: { children: ReactNode; userNicknames?: Record<string, string>; showTimestamp?: boolean; theme: Theme; preparation?: SharedFeedPreparation; mode: 'blivechat' | 'blivechat-open'; padding: number; scale: number; nativeOnly?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const preparationState = useSharedFeedPreparation(preparation);
  const ready = preparationState === 'ready';
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const nicknames = useVoiceSettings(state => userNicknames ?? state.userNicknames);
  useLayoutEffect(() => {
    if (!ready) return;
    const element = host.current!;
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open', delegatesFocus: true });
    const orderNode = document.createElement('style'); orderNode.textContent = layerOrder; root.prepend(orderNode);
    const viewport = document.createElement('div'); viewport.className = 'blc-viewport'; viewport.dataset.feedCoordinateScale = String(scale);
    viewport.style.zoom = String(scale);
    const body = document.createElement('div'); body.className = 'blc-body'; body.dataset.bbHostManaged = 'true'; body.dataset.bbHostRenderMode = 'dashboard';
    const retained = [layerOrder, appCss, theme.css, structure].map(retainSheet);
    root.adoptedStyleSheets = retained.map(item => item.sheet);
    const releaseFonts = retainFonts(element.ownerDocument, theme.imports.join('\n') + '\n' + theme.fontCss);
    viewport.append(body); root.append(viewport);
    const updateSize = () => {
      // OBS 预览会缩放整张画布，排版使用变换前的尺寸。
      const width = Math.max(0, element.clientWidth - padding * 2) / scale;
      const height = Math.max(0, element.clientHeight - padding * 2) / scale;
      viewport.style.width = `${width}px`; viewport.style.height = `${height}px`;
      element.style.setProperty('--blc-vw', `${width / 100}px`);
      element.style.setProperty('--blc-vh', `${height / 100}px`);
    };
    const resize = new ResizeObserver(updateSize); resize.observe(element); updateSize(); setTarget(body);
    return () => { resize.disconnect(); viewport.remove(); orderNode.remove(); root.adoptedStyleSheets = []; retained.forEach(item => item.release()); releaseFonts(); };
  }, [theme, padding, scale, ready]);
  const tag = (name: string, props: Record<string, unknown>, child: ReactNode) => createElement(name, props, child);
  const content = nativeOnly ? <BlcSharedNativePartition scale={scale} mode={mode}>{children}</BlcSharedNativePartition> : children;
  const list = <div id="item-offset" className="style-scope yt-live-chat-item-list-renderer"><div id="items" className="style-scope yt-live-chat-item-list-renderer">{mode === 'blivechat-open' ? <div id="chat-items" className="style-scope yt-live-chat-item-list-renderer">{content}</div> : content}</div></div>;
  return <div ref={host} data-blc-shared-feed={mode} data-blc-native-partition={nativeOnly || undefined} style={{ width: '100%', height: '100%', minHeight: 0, padding, boxSizing: 'border-box' }}>
    <CompatibleFrameStatus ready={ready} error={preparationState === 'error' ? uiText("compatibleFrameStatus.useCompatibleFrameLoad.timer") : null} onRetry={() => preparation?.retry()} />
    {target && createPortal(<CompatibleHostControlsProvider host={nativeOnly ? null : host.current!}><BlcNicknameContext.Provider value={nicknames}><div id="app">{tag('yt-live-chat-renderer', { className: 'style-scope yt-live-chat-app', 'hide-timestamps': showTimestamp ? undefined : true, style: { '--scrollbar-width': '11px' } }, tag('yt-live-chat-item-list-renderer', { className: 'style-scope yt-live-chat-renderer', 'allow-scroll': true }, <div id="item-scroller" className="style-scope yt-live-chat-item-list-renderer">{list}</div>))}</div></BlcNicknameContext.Provider></CompatibleHostControlsProvider>, target)}
  </div>;
}

export function prepareBlcSharedTheme(css: string) {
  const theme = compileBlcSharedFeedCss(css);
  const remote = theme.imports.filter(rule => !/fonts\.(googleapis|gstatic)\.com/.test(rule));
  const preparation = remote.length ? createSharedFeedPreparation(() => expandSharedFeedImports(css, async url => {
    if (isTauri()) return (await loadRemoteCss(url)).css;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`CSS ${response.status}`);
    return response.text();
  }, location.href).then(expanded => { Object.assign(theme, compileBlcSharedFeedCss(expanded)); })) : undefined;
  return { theme, preparation };
}

export function blcRowElement(node: ReactNode, tokens: string | undefined, id: string, event: DanmakuEvent) {
  return <span className="blc-source-slot" style={{ display: 'contents' }} ref={element => {
    const child = element?.firstElementChild as HTMLElement | null | undefined;
    child?.setAttribute('data-id', id);
    if (tokens) child?.setAttribute('data-blc-position', tokens); else child?.removeAttribute('data-blc-position');
    if (child) {
      reconcileCompatibleRecall(child, event.danmuDeleted === true);
      if (event.gift) {
        const kind = event.gift.blindGiftName ? 'blind' : event.gift.coinType === 'gold' ? 'normal' : 'free';
        if (child.hasAttribute('data-openlive-gift-kind')) child.setAttribute('data-openlive-gift-kind', kind);
        if (child.hasAttribute('data-blc-gift-kind')) child.setAttribute('data-blc-gift-kind', kind);
      }
      const medal = event.user?.medal;
      if (child.hasAttribute('data-openlive-kind') && child.tagName === 'YT-LIVE-CHAT-TEXT-MESSAGE-RENDERER') {
        child.setAttribute('is-fan-group', String(Boolean(medal?.name) && medal?.isLighted !== false));
        child.setAttribute('medal-level', String(medal?.level ?? 0));
      }
      if (typeof medal?.isLighted === 'boolean') child.setAttribute('data-openlive-medal-lighted', String(medal.isLighted)); else child.removeAttribute('data-openlive-medal-lighted');
      if (typeof medal?.isCurrentRoom === 'boolean') child.setAttribute('data-openlive-medal-current-room', String(medal.isCurrentRoom)); else child.removeAttribute('data-openlive-medal-current-room');
    }
  }}>{node}</span>;
}

export function createBlivechatSharedFeed(target: PublishedBlivechatTarget, roomId: number | null): CompatibleEventRenderWithRoot {
  const published = resolvePublishedBlivechatRender(target, { target: target.context.target, targetId: target.context.targetId, roomId, placement: 'main' });
  const descriptor = published.listSurface!;
  const showTimestamp = target.context.target === "obs" && target.document.settings.showTimestamp === true;
  const { theme, preparation } = prepareBlcSharedTheme(`${sourceDocumentCss.replace(/url\((assets\/[^)]+)\)/g, 'url(/blivechat/$1)')}\n${descriptor.css}`);
  function SourceEvent({event, context}: {event: DanmakuEvent; context: CompatibleEventRenderContext}) {
    const nicknames = useContext(BlcNicknameContext);
    const projection = projectCompatibleDisplayNames(projectBlivechatSharedEvent(event, roomId), event, nicknames, false);
    if (!projection) return null;
    const position = context.listPosition;
    return blcRowElement(BlivechatProjectionView({ projection, placement: 'main', showGiftName: target.document.settings.showGiftName === true, showTimestamp, maskUsername: descriptor.maskUsername, enableBilibiliVideoLinks: context.enableBilibiliVideoLinks }), position ? sharedFeedPositionTokens(theme.positions, position.index, position.count) : undefined, context.eventId, event);
  }
  const render = ((event, context) => <SourceEvent event={event} context={context} />) as CompatibleEventRenderWithRoot;
  render.eventDecision = event => event.scDeleted === true ? 'omit' : published.eventDecision?.(event) ?? 'render';
  render.measureRow = measureBlcSharedRow;
  render.rootProps = { rendererMode: 'blivechat-shared-feed', placement: 'main' };
  render.feedBoundary = ({ children, userNicknames, padding, scale, nativeOnly }) => <BlcSharedBoundary showTimestamp={showTimestamp} nativeOnly={nativeOnly} theme={theme} preparation={preparation} mode="blivechat" padding={padding} userNicknames={userNicknames} scale={scale}>{children}</BlcSharedBoundary>;
  return render;
}
