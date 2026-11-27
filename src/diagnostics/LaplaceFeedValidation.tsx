import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PartitionColumn } from '../components/PartitionColumn';
import { createFeedScrollSession, type FeedScrollSession } from '../events/feedScroll';
import { getPartitionColumns, type SceneRegionId } from '../components/sceneLayout';
import { DEFAULT_EVENT_DISPLAY_PREFERENCES } from '../eventDisplaySettings';
import { DEFAULT_EVENT_STYLE_SETTINGS } from '../eventStyleSettings';
import { MsgType, type DanmakuEvent } from '../protocol/types';
import { getOriginalSamples } from '../compat/laplace/renderer/samples';
import { resolvePublishedLaplaceRender } from '../compat/laplace/runtime';
import { createLaplaceSharedFeed } from '../compat/laplace/LaplaceSharedFeed';
import { DEFAULT_LAPLACE_SETTINGS } from '../compat/laplace/settings';
import { createCustomThemeDocument } from '../themes/themeTypes';
import { updateEventProjection, DEFAULT_EVENT_FILTERS, type EventProjection } from '../events/eventView';
import { CompatibleOutputSchemeContext } from '../themes/compatPreviewScheme';
import { useVoiceSettings } from '../voice/voiceSettings';
const templateFiles = import.meta.glob('../../public/laplace/templates/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const templates = Object.fromEntries(Object.entries(templateFiles).map(([path, css]) => [path.split('/').pop()!.replace('.css', ''), css]));
const themeNames: Record<string, string> = { simple: '简单', 'bubble-next': '明前奶绿 Next', blank: '无模板', imported: '导入样式校验' };
import '../App.css';
import '../eventStyle.css';
import './laplaceFeedValidation.css';

const query = new URLSearchParams(location.search);
const mode = query.get('mode') || 'shared';
const initialTheme = query.get('theme') || 'simple';
const displayScale = Number(query.get('scale')) || 1;
const roomId = 545068;
const regions: SceneRegionId[] = ['danmu', 'interact', 'gift', 'superChat', 'guard'];
const samples = getOriginalSamples('design').filter(event => query.has('allEvents') || ['message', 'interaction', 'gift', 'superchat', 'toast'].includes(event.type));
const code: Record<string, MsgType> = { message: MsgType.Danmu, interaction: MsgType.Interact, gift: MsgType.Gift, superchat: MsgType.SuperChat, toast: MsgType.GuardBuy };
let nextId = 0;
function nextEvent(): DanmakuEvent {
  const original = samples[nextId % samples.length] as Record<string, any>;
  const n = ++nextId, ts = 1_795_766_400_000 + n * 1000;
  const data: Record<string, any> = { ...structuredClone(original), id: `event-${n}`, origin: roomId, originIdx: n, timestamp: ts, timestampNormalized: ts, avatar: '/media/noface.gif' };
  const price = Number(data.priceNormalized) || 30;
  const eventCode = code[data.type] ?? MsgType.Danmu;
  return { id: data.id, roomId, msgType: eventCode, ts,
    text: String(data.message || '一起听直播，今天也要开心。'), interactKind: 'entry',
    user: { uid: String(data.uid || n), uname: String(data.username || `观众${n}`), avatar: data.avatar, guardLevel: 0 },
    ...(data.type === 'gift' ? { gift: { name: data.giftName || '小心心', giftId: data.giftId || 1, count: data.giftAmount || 1, price: price * 1000, total: price * 1000, totalRmb: price, coinType: 'gold', icon: '/laplace/gifts/gift-fallback.png' } } : {}),
    ...(data.type === 'superchat' ? { sc: { price, message: String(data.message || '支持主播！') } } : {}),
    ...(data.type === 'toast' ? { guard: { level: 1, count: 1, unit: '月', price: 138000, priceRmb: 138, action: '开通' } } : {}),
    laplace: { event: data, platform: 'bilibili', sourceMode: 'direct', sourceCommand: 'DANMU_MSG', timestampFallback: false, timestampUnit: 'ms' },
  } as unknown as DanmakuEvent;
}

function Validation() {
  const [events, setEvents] = useState(() => Array.from({ length: Number(query.get('count')) || 10000 }, nextEvent));
  const [theme, setTheme] = useState(initialTheme);
  const [scheme, setScheme] = useState<'light' | 'dark'>(query.get('scheme') === 'dark' ? 'dark' : 'light');
  useLayoutEffect(() => { window.document.documentElement.classList.toggle('dark', scheme === 'dark'); }, [scheme]);
  const [active, setActive] = useState<SceneRegionId[]>(regions);
  const [leftRatio, setLeftRatio] = useState(.5);
  const [leftBoundaries, setLeftBoundaries] = useState([.55]);
  const [rightBoundaries, setRightBoundaries] = useState([.34, .67]);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [favorites, setFavorites] = useState<string[]>([]);
  const [lastAction, setLastAction] = useState('');
  const [direction, setDirection] = useState<'bottom' | 'top'>('bottom');
  const area = useRef<HTMLDivElement>(null);
  const sessions = useRef(new Map<string, FeedScrollSession>());
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const document = useMemo(() => ({ ...createCustomThemeDocument({ themeId: `validation-${theme}`, mode: 'laplace', name: theme, author: '', version: '1' }), settings: { ...DEFAULT_LAPLACE_SETTINGS, baseFontSize: 20, colorScheme: 'light', sceneName: 'next', ...(query.has('showMedal') ? { showMedal: true, showMedalCurrentRoomOnly: query.has('currentRoomOnly') } : {}) }, styles: { baseCss: theme === 'imported' ? '@import url("/laplace/templates/simple.css");' : templates[theme] || templates.simple, visualCss: '', customCss: '' } }), [theme]);
  const target = useMemo(() => ({ document, context: { target: 'live' as const, targetId: 'live', roomId: String(roomId), placement: 'main' as const, displayScale: 1 } }), [document]);
  const sharedRender = useMemo(() => mode === 'shared' ? createLaplaceSharedFeed(target, roomId) : undefined, [target]);
  useLayoutEffect(() => sharedRender?.retainStyleSheets(), [sharedRender]);
  const render = useMemo(() => mode === 'native' ? undefined : mode === 'iframe'
    ? resolvePublishedLaplaceRender(target, { ...target.context, roomId }) : sharedRender, [target, sharedRender]);
  const projectionCache = useRef<Partial<Record<SceneRegionId, EventProjection>>>({});
  const projections = useMemo(() => {
    const next = Object.fromEntries(regions.map(region => [region, updateEventProjection(projectionCache.current[region] || null, events, region, DEFAULT_EVENT_FILTERS, 0, roomId, {}, 'unit', false, true, true)])) as Record<SceneRegionId, EventProjection>;
    projectionCache.current = next;
    return next;
  }, [events]);
  const columns = getPartitionColumns(active);
  const append = (count: number) => setEvents(current => [...current, ...Array.from({ length: count }, nextEvent)]);
  const menu = {
    onSpeakEvent: (event: DanmakuEvent) => setLastAction(`播报：${event.id}`),
    onUserFilter: (user: { uid: string; uname: string }) => setLastAction(`筛选：${user.uname}（${user.uid}）`),
    isFavorite: (event: DanmakuEvent) => favorites.includes(event.id),
    onToggleFavorite: (event: DanmakuEvent) => setFavorites(current => current.includes(event.id) ? current.filter(id => id !== event.id) : [...current, event.id]),
    isMarked: (region: string, event: DanmakuEvent) => marks[region] === event.id,
    onToggleMark: (region: string, event: DanmakuEvent) => setMarks(current => ({ ...current, [region]: current[region] === event.id ? '' : event.id })),
  };
  const common = { events, projections, queryActive: false, getFeedSession: (key: string, count: number) => {
    if (!sessions.current.has(key)) sessions.current.set(key, createFeedScrollSession(count));
    return { feedKey: key, feedSession: sessions.current.get(key)! };
  }, liveLayout: true, displayScale, enableBilibiliVideoLinks: query.has('videoLinks'), eventAreaRef: area, compatibleEventRender: render, onUserFilter: menu.onUserFilter, onPlayGiftEffect: (event: DanmakuEvent) => setLastAction(`特效：${event.id}`), displayPreferences: { ...DEFAULT_EVENT_DISPLAY_PREFERENCES, eventAnimationPreset: 'none' as const }, eventStyleSettings: DEFAULT_EVENT_STYLE_SETTINGS, eventFontSize: 20, eventMenuHandlers: menu, scrollDirection: direction, contentAlignment: 'top' as const };
  (window as any).feedValidation = { append, replace: setEvents, nicknames: (value: Record<string, string>) => useVoiceSettings.setState({ userNicknames: value }), events: () => events.length, sessions: () => [...sessions.current].map(([key, value]) => ({ key, ...value })), stop: () => { if (timer.current) clearInterval(timer.current); timer.current = null; } };
  return <CompatibleOutputSchemeContext.Provider value={scheme}><div className="validation-app">
    <header><strong>LAPLACE 五区验证</strong><span>{mode === 'shared' ? '公共虚拟列表' : mode === 'iframe' ? '现有兼容列表' : '原生列表'}</span><label>主题 <select aria-label="主题" value={theme} onChange={event => setTheme(event.target.value)}>{[...Object.keys(templates), "imported"].map(name => <option key={name} value={name}>{themeNames[name] || name}</option>)}</select></label>
      <button onClick={() => setScheme(current => current === 'light' ? 'dark' : 'light')}>切换明暗</button><button onClick={() => setDirection(current => current === 'bottom' ? 'top' : 'bottom')}>切换方向</button>
      <button onClick={() => append(100)}>追加100条</button><button onClick={() => { if (timer.current) { clearInterval(timer.current); timer.current = null; } else timer.current = setInterval(() => append(1), 100); }}>开始／停止入流</button><span>事件 {events.length}</span></header>
    <nav>{regions.map(region => <label key={region}><input type="checkbox" checked={active.includes(region)} onChange={() => setActive(current => current.includes(region) ? current.filter(value => value !== region) : [...current, region])} />{{ danmu: '弹幕', interact: '互动', gift: '礼物', superChat: 'SC', guard: '大航海' }[region]}</label>)}<span role="status">{lastAction}{favorites.length ? ` 已收藏${favorites.length}条` : ''}</span></nav>
    <main ref={area} className="validation-partitions" style={{ gridTemplateColumns: columns.left.length && columns.right.length ? `minmax(0,${leftRatio}fr) 4px minmax(0,${1-leftRatio}fr)` : 'minmax(0,1fr)' }}>
      {!!columns.left.length && <PartitionColumn {...common} regions={columns.left} boundaries={leftBoundaries} onBoundaryChange={(index, value) => setLeftBoundaries(current => current.map((item, n) => n === index ? value : item))} sideLabel="弹幕与互动" />}
      {!!columns.left.length && !!columns.right.length && <div role="separator" tabIndex={0} aria-label="调整左右区域宽度" className="validation-separator" onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)} onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId) && area.current) { const rect = area.current.getBoundingClientRect(); setLeftRatio(Math.max(.28, Math.min(.72, (event.clientX - rect.left) / rect.width))); } }} onPointerUp={event => event.currentTarget.releasePointerCapture(event.pointerId)} />}
      {!!columns.right.length && <PartitionColumn {...common} regions={columns.right} boundaries={rightBoundaries} onBoundaryChange={(index, value) => setRightBoundaries(current => current.map((item, n) => n === index ? value : item))} sideLabel="礼物与付费事件" />}
    </main>
  </div></CompatibleOutputSchemeContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<Validation />);
