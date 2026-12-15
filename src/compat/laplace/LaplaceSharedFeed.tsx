import { createSharedFeedSequence } from './sharedFeedSequence';
import { CompatibleFrameStatus } from '../../components/CompatibleFrameStatus';
import { CompatibleHostControlsProvider } from '../CompatibleHostControls';
import { uiText } from '../../i18n';
import { createSharedFeedPreparation, type SharedFeedPreparation } from '../sharedFeedPreparation';
import { useSharedFeedPreparation } from '../useSharedFeedPreparation';
import { memo, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import appCss from '../../App.css?inline';
import { sharedFeedPositionTokens } from './sharedFeedCss';
import { expandSharedFeedImports, prepareSharedFeedTheme, type SharedFeedTheme } from './sharedFeedTheme';
import { isTauri } from '@tauri-apps/api/core';
import { loadRemoteCss } from './styleLoader';
import { measureSharedFeedRow } from './sharedFeedLayout';
import { advanceSharedFeedMotion, type SharedFeedMotionState } from './sharedFeedMotion';
import { sharedFeedMedia } from './sharedFeedMedia';
import { laplaceHostElementPresentation } from './projection';
import { resolvePublishedLaplaceItemRender, type PublishedLaplaceTarget } from './runtime';
import type { CompatibleEventRenderWithRoot } from '../CompatibleEventRenderer';
import { LaplaceEventRenderer, LaplaceRenderContext } from './renderer/independent';
import type { DanmakuEvent, RoomGuardProfile } from '../../protocol/types';
import { laplaceRoomGuardContext } from './roomGuardContext';
import { useCompatibleOutputScheme } from '../../themes/compatPreviewScheme';
import { useVoiceSettings } from '../../voice/voiceSettings';
import { projectCompatibleDisplayNames } from '../compatibleDisplayNames';
import { COMPATIBLE_RECALL_CSS } from '../../../public/compatibleEventStatus.mjs';
// @ts-expect-error 共享的来源资源解析器。
import { defaultOptions, resolveAsset } from './renderer/runtime-context.mjs';

const sheets = new Map<string, { sheet: CSSStyleSheet; users: number }>();
const fontsByDocument = new WeakMap<Document, Map<string, { style: HTMLStyleElement; users: number }>>();
const hostCss = `:host{display:block;width:100%;max-width:none;height:100%;min-height:0;position:relative;--laplace-rem:16px;--laplace-vh:1px;--laplace-vw:1px;container:laplace-viewport/size}
.laplace-body:has([data-page="dashboard"]){position:relative;inset:auto}
.laplace-body,main,.events-list-wrap,.laplace-list-viewport{height:100%;min-height:0;width:100%}
.laplace-body{font-size:16px}.events-list-wrap{display:block!important}
.event-area{padding:0!important;scrollbar-width:none}.event-row-slot-content{display:flow-root;padding:0!important;margin:0!important}
.compatible-event-interaction-host{display:flow-root}.event-row-slot{overflow:visible}
.feed-virtual-viewport{min-height:100%}
.laplace-floating-layer{position:absolute;inset:0;pointer-events:none;z-index:100}
[data-laplace-medal-hidden] .fans-medal{display:none!important}
${COMPATIBLE_RECALL_CSS}
`;

function sharedSheet(css: string) {
  let entry = sheets.get(css);
  if (!entry) {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(css);
    entry = { sheet, users: 0 }; sheets.set(css, entry);
  }
  entry.users++;
  return { sheet: entry.sheet, release: () => { if (--entry.users === 0) sheets.delete(css); } };
}

function registerFonts(value: string, document: Document) {
  if (!value) return () => {};
  let registry = fontsByDocument.get(document);
  if (!registry) { registry = new Map(); fontsByDocument.set(document, registry); }
  let entry = registry.get(value);
  if (!entry) {
    const style = document.createElement('style'); style.dataset.laplaceFonts = ''; style.textContent = value; document.head.append(style);
    entry = { style, users: 0 }; registry.set(value, entry);
  }
  entry.users++;
  return () => { if (--entry.users === 0) { entry.style.remove(); registry.delete(value); } };
}

function SharedBoundary({ children, userNicknames, theme, preparation, settings: configuredSettings, padding, scale, tailIds, roomGuardProfile }: { children: ReactNode; userNicknames?: Record<string, string>; theme: SharedFeedTheme; preparation?: SharedFeedPreparation; settings: Record<string, unknown>; padding: number; scale: number; tailIds: readonly string[]; roomGuardProfile?: RoomGuardProfile }) {
  const scheme = useCompatibleOutputScheme();
  const nicknames = useVoiceSettings(state => userNicknames ?? state.userNicknames);
  const settings = useMemo<Record<string, unknown>>(() => ({ ...configuredSettings, colorScheme: scheme }), [configuredSettings, scheme]);
  const host = useRef<HTMLDivElement>(null);
  const preparationState = useSharedFeedPreparation(preparation);
  const ready = preparationState === 'ready';
  const [target, setTarget] = useState<{ body: HTMLDivElement; floating: HTMLDivElement } | null>(null);
  const motion = useRef<SharedFeedMotionState | null>(null);
  useLayoutEffect(() => {
    const wrap = target?.body.querySelector('.events-list-wrap');
    if (!wrap) return;
    const update = () => {
      const next = advanceSharedFeedMotion(motion.current, tailIds, Date.now()); motion.current = next;
      wrap.classList.toggle('reduced-motion', next.arrivals.length > 6);
      wrap.classList.toggle('can-motion', next.arrivals.length <= 6);
    };
    update();
    const oldest = motion.current?.arrivals[0];
    if (oldest === undefined) return;
    const timer = setTimeout(update, Math.max(1, oldest + 1001 - Date.now()));
    return () => clearTimeout(timer);
  }, [tailIds, target]);
  const surfaceContext = useMemo(() => ({ settings, nicknames, tooltipRoot: target?.floating, tooltipScale: scale,
    dashboardLiveGuards: laplaceRoomGuardContext(roomGuardProfile) }), [settings, nicknames, target, roomGuardProfile, scale]);
  useLayoutEffect(() => {
    if (!target || !host.current) return;
    const scheme = String(settings.colorScheme || 'light');
    host.current.dataset.theme = scheme; target.body.dataset.theme = scheme;
    target.body.classList.toggle('dark', scheme === 'dark'); target.body.classList.toggle('light', scheme !== 'dark');
  }, [target, settings.colorScheme]);
  useLayoutEffect(() => {
    if (!ready) return;
    const element = host.current!;
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
    const viewport = document.createElement('div'); viewport.className = 'laplace-viewport';
    viewport.dataset.feedCoordinateScale = String(scale);
    Object.assign(viewport.style, { zoom: String(scale), width: '100%', height: '100%', position: 'relative', container: 'laplace-viewport / size' });
    element.dataset.theme = String(settings.colorScheme || 'light');
    element.dataset.showTimestamp = String(settings.showTimestamp === true);
    const container = document.createElement('div');
    container.className = `laplace-body scheme-wrap ${settings.colorScheme === 'dark' ? 'dark' : 'light'}`;
    container.dataset.theme = String(settings.colorScheme || 'light');
    const floating = document.createElement('div'); floating.className = 'laplace-floating-layer'; container.append(floating);
    const retainedSheets = [appCss, theme.css, laplaceHostElementPresentation(settings, []).css, hostCss].map(sharedSheet);
    root.adoptedStyleSheets = retainedSheets.map(entry => entry.sheet);
    viewport.append(container); root.append(viewport);
    element.style.setProperty('--event-font-size', `${settings.baseFontSize || 20}px`);
    const releaseThemeFonts = registerFonts(theme.fontCss, document);
    const resize = new ResizeObserver(() => {
      const width = element.clientWidth - padding * 2, height = element.clientHeight - padding * 2;
      if (width) element.style.setProperty('--laplace-vw', `${width / scale / 100}px`);
      if (height) element.style.setProperty('--laplace-vh', `${height / scale / 100}px`);
    });
    resize.observe(element); setTarget({ body: container, floating });
    return () => {
      resize.disconnect(); viewport.remove(); root.adoptedStyleSheets = [];
      retainedSheets.forEach(entry => entry.release()); releaseThemeFonts();
    };
  }, [theme, padding, ready, scale]);
  return <div ref={host} data-laplace-shared-feed style={{ width: '100%', height: '100%', minHeight: 0, padding, boxSizing: 'border-box' }}>
    <CompatibleFrameStatus ready={ready} error={preparationState === 'error' ? uiText("compatibleFrameStatus.useCompatibleFrameLoad.timer") : null} onRetry={() => preparation?.retry()} />
    {target && createPortal(<CompatibleHostControlsProvider host={host.current!}><LaplaceRenderContext.Provider value={surfaceContext}><main data-page="dashboard" className="group/dashboard"><div className={`events-list-wrap scheme-${settings.colorScheme || 'light'} ${settings.sceneName ? `scene-${settings.sceneName}` : ''} ${motion.current && motion.current.arrivals.length > 6 ? 'reduced-motion' : 'can-motion'}`}><div className="laplace-list-viewport event-list _eventList_1yte6_2">{children}</div></div></main></LaplaceRenderContext.Provider></CompatibleHostControlsProvider>, target.body)}
  </div>;
}

/** 来源组件只呈现单条事件；范围、测量、菜单和阅读均由公共 EventList 管理。 */
export function createLaplaceSharedFeed(target: PublishedLaplaceTarget, roomId: number | null): CompatibleEventRenderWithRoot & { retainStyleSheets: () => () => void } {
  const published = resolvePublishedLaplaceItemRender(target, { target: target.context.target, targetId: target.context.targetId, roomId, placement: 'main' });
  const descriptor = published.listSurface!;
  const theme = prepareSharedFeedTheme(descriptor.css);
  const preparation = theme.remoteImports.length ? createSharedFeedPreparation(() => expandSharedFeedImports(descriptor.css, async url => {
    if (isTauri()) return (await loadRemoteCss(url)).css;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`CSS ${response.status}`);
    return response.text();
  }, document.baseURI).then(css => { Object.assign(theme, prepareSharedFeedTheme(css)); })) : undefined;
  const settings = { ...defaultOptions, ...descriptor.config };
  const sequenceFor = createSharedFeedSequence();
  const SourceEvent = memo(function SourceEvent({ event, positionTokens, enableBilibiliVideoLinks }: { event: DanmakuEvent; positionTokens?: string; enableBilibiliVideoLinks: boolean }) {
    const surface = useContext(LaplaceRenderContext) as Record<string, unknown>;
    const projected = useMemo(() => {
      const sequence = sequenceFor(event);
      return descriptor.project(event, sequence) as Record<string, any> | null;
    }, [event]);
    const data = useMemo(() => projectCompatibleDisplayNames(projected, event, (surface.nicknames || {}) as Record<string, string>, descriptor.maskUsername === true), [projected, event, surface.nicknames]);
    const value = useMemo(() => ({ ...surface, settings: surface.settings || settings, hostRow: true, recalled: event.danmuDeleted, enableBilibiliVideoLinks, positionTokens, resolveAsset: (url: string) => typeof url === 'string' && data ? sharedFeedMedia(url, data) || resolveAsset(url, false) : url }), [data, positionTokens, surface, event.danmuDeleted, enableBilibiliVideoLinks]);
    if (!data) return null;
    return <LaplaceRenderContext.Provider value={value as any}>
      <LaplaceEventRenderer data={data} as="normal" mode={published.laplaceMode} />
    </LaplaceRenderContext.Provider>;
  });
  const render = ((event, context) => {
    const position = context.listPosition;
    return <SourceEvent event={event} enableBilibiliVideoLinks={context.enableBilibiliVideoLinks} positionTokens={position ? sharedFeedPositionTokens(theme.positions, position.index, position.count) : undefined} />;
  }) as CompatibleEventRenderWithRoot & { retainStyleSheets: () => () => void };
  render.retainStyleSheets = () => {
    let active = true;
    let retained: ReturnType<typeof sharedSheet>[] = [];
    const retain = () => {
      if (active) retained = [appCss, theme.css, laplaceHostElementPresentation(settings, []).css, hostCss].map(sharedSheet);
    };
    const unsubscribe = preparation?.subscribe(() => { if (preparation.getSnapshot() === 'ready') retain(); });
    if (!preparation || preparation.getSnapshot() === 'ready') retain();
    return () => { active = false; unsubscribe?.(); retained.forEach(entry => entry.release()); retained = []; };
  };
  render.eventDecision = published.eventDecision;
  render.measureRow = measureSharedFeedRow;
  render.rootProps = { rendererMode: 'laplace-shared-feed', placement: 'main' };
  render.feedBoundary = ({ children, userNicknames, padding, scale, tailIds, roomGuardProfile }) => <SharedBoundary theme={theme} preparation={preparation} settings={settings} padding={padding} userNicknames={userNicknames} scale={scale} tailIds={tailIds} roomGuardProfile={roomGuardProfile}>{children}</SharedBoundary>;
  return render;
}
