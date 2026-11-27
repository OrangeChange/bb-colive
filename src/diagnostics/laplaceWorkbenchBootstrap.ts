import { useConnection } from '../stores/connection';
import { useSession } from '../stores/session';
import { MsgType, type DanmakuEvent } from '../protocol/types';
import { getOriginalSamples } from '../compat/laplace/renderer/samples';
import { createCustomThemeDocument } from '../themes/themeTypes';
import { DEFAULT_LAPLACE_SETTINGS } from '../compat/laplace/settings';
import { laplaceThemeRuntime } from '../compat/laplace/runtime';
import { tauriThemeStoragePort } from '../themes/themeRepository';
import { installCompatibleEventRenderResolver } from '../compat/CompatibleEventRenderer';
import { createBuiltinNativeTheme } from '../themes/nativeBuiltinThemes';
import { publishNativeThemeTarget } from '../themes/nativeThemeRuntime';
import { blivechatThemeRuntime } from '../compat/blivechat/runtime';
import { DEFAULT_BLIVECHAT_THEME_SETTINGS } from '../compat/blivechat/theme';
import { BLIVECHAT_SOURCE_CSS } from '../compat/blivechat/source';
import { openLiveThemeRuntime } from '../compat/openlive/runtime';
import { DEFAULT_OPENLIVE_THEME_SETTINGS } from '../compat/openlive/theme';
import { OPENLIVE_SOURCE_CSS } from '../compat/openlive/source';
import { setLiveNativeThemeProjection } from '../themes/nativeThemeRuntimeState';
import { loadGiftEffectResources, getEventEffect } from '../protocol/giftEffects';

const files = import.meta.glob('../../public/laplace/templates/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const blcFiles = import.meta.glob('../../resources/theme-catalog/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const roomId = 545068;
const samples = getOriginalSamples('design').filter(e => ['message', 'interaction', 'gift', 'superchat', 'toast'].includes(e.type));
let nextId = 0;
let sampleMode = 'shared';
let stopReference: (() => void) | undefined;
function event(): DanmakuEvent {
  const original = samples[nextId % samples.length] as Record<string, any>;
  const n = ++nextId, ts = 1_795_766_400_000 + n * 1000;
  const data: Record<string, any> = { ...structuredClone(original), id: `isolation-${n}`, origin: roomId, originIdx: n, timestamp: ts, timestampNormalized: ts, avatar: '/media/noface.gif' };
  const code: Record<string, MsgType> = { message: MsgType.Danmu, interaction: MsgType.Interact, gift: MsgType.Gift, superchat: MsgType.SuperChat, toast: MsgType.GuardBuy };
  const price = Number(data.priceNormalized) || 30;
  return { id: data.id, roomId, msgType: code[data.type], ts, text: String(data.message || '离线样式验收'), interactKind: 'entry',
    user: { uid: String(data.uid || n), uname: String(data.username || `观众${n}`), avatar: data.avatar, guardLevel: 0, ...(sampleMode.startsWith('blivechat') ? { medal: { name: '验收粉丝牌', level: 10, isLighted: true, isCurrentRoom: true } } : {}) },
    ...(data.type === 'gift' ? { gift: { name: data.giftName || '小心心', giftId: data.giftId || 1, count: data.giftAmount || 1, price: price * 1000, total: price * 1000, totalRmb: price, coinType: 'gold', icon: '/laplace/gifts/gift-fallback.png' } } : {}),
    ...(data.type === 'superchat' ? { sc: { price, message: data.message || '支持主播！' } } : {}),
    ...(data.type === 'toast' ? { guard: { level: 1, count: 1, unit: '月', price: 138000, priceRmb: 138, action: '开通' } } : {}),
    laplace: { event: data, platform: 'bilibili', sourceMode: 'direct', sourceCommand: 'DANMU_MSG', timestampFallback: false, timestampUnit: 'ms' },
  } as unknown as DanmakuEvent;
}
function setEvents(events: DanmakuEvent[]) {
  useConnection.setState({ state: { status: 'connected', roomId, roomIdInput: String(roomId), anchorName: '离线样式验收', title: '离线样式验收', liveStatus: 1 }, events, listCount: events.length, sessions: { [roomId]: { events, stats: {}, listCount: events.length } } });
}
async function applyTheme(name = 'bubble-next') {
  const css = files[`../../public/laplace/templates/${name}.css`];
  if (!css) throw Error('找不到验收主题');
  const saved = await tauriThemeStoragePort.read(`isolation-laplace-${name}`);
  const document = saved || createCustomThemeDocument({ themeId: `isolation-laplace-${name}`, mode: 'laplace', name: `隔离验收 · ${name}`, author: '', version: '1' });
  if (!saved) {
    document.settings = { ...DEFAULT_LAPLACE_SETTINGS, baseFontSize: 20, sceneName: 'next' };
    document.styles = { baseCss: css, visualCss: '', customCss: '' };
    await tauriThemeStoragePort.write(document);
  }
  await laplaceThemeRuntime.start();
  await laplaceThemeRuntime.publish(document, { target: 'live', targetId: 'live', roomId: String(roomId), displayScale: 1 });
}
async function applyBlcTheme(mode = 'blivechat', name = 'default') {
  if (mode !== 'blivechat' && mode !== 'blivechat-open') throw Error('不支持该隔离版本');
  const file = ['default', 'classic', 'wechat'].includes(name) ? `${mode}-${name}` : `openlive-${name}`;
  const css = name === 'default' ? mode === 'blivechat' ? BLIVECHAT_SOURCE_CSS : OPENLIVE_SOURCE_CSS : blcFiles[`../../resources/theme-catalog/${file}.css`];
  if (!css) throw Error('找不到 BLC 验收主题');
  const saved = await tauriThemeStoragePort.read(`isolation-${mode}-${name}`);
  const document = saved || createCustomThemeDocument({ themeId: `isolation-${mode}-${name}`, mode, name: `隔离验收 · ${mode} · ${name}`, author: '', version: '1' });
  if (!saved) {
    document.settings = mode === 'blivechat' ? { ...DEFAULT_BLIVECHAT_THEME_SETTINGS } : { ...DEFAULT_OPENLIVE_THEME_SETTINGS };
    document.styles = { baseCss: css, visualCss: '', customCss: '' };
    await tauriThemeStoragePort.write(document);
  }
  const runtime = mode === 'blivechat' ? blivechatThemeRuntime : openLiveThemeRuntime;
  await runtime.start();
  await runtime.publish(document, { target: 'live', targetId: 'live', roomId: String(roomId), displayScale: 1 });
}
(window as any).laplaceWorkbench = {
  phase: () => useSession.getState().phase,
  async prepare(count = 10000, mode = 'shared') {
    sampleMode = mode;
    useSession.setState({ phase: 'loggedIn', session: { cookie: '', refreshToken: '', mid: '0', uname: '离线验收', savedAt: Date.now() }, error: null });
    nextId = 0; setEvents(Array.from({ length: count }, event));
    if (mode === 'native') await publishNativeThemeTarget(createBuiltinNativeTheme('native-default'), 'live', 'live');
    else if (mode.startsWith('blivechat')) await applyBlcTheme(mode);
    else await applyTheme();
  },
  append(count = 100) { setEvents([...useConnection.getState().events, ...Array.from({ length: count }, event)]); },
  setInteractionLike(enabled: boolean) {
    const events = useConnection.getState().events;
    const index = events.findIndex(event => event.msgType === MsgType.Interact);
    setEvents(events.map((event, position) => position === index ? { ...event, interactKind: enabled ? 'like' : 'entry', likeCount: 1 } : event));
  },
  applyTheme,
  applyBlcTheme,
  async applyBuiltinOpenLiveTheme() {
    const document = await tauriThemeStoragePort.read('blivechat-open-default');
    if (!document || document.origin !== 'builtin') throw Error('找不到开放版默认内置主题');
    await openLiveThemeRuntime.start();
    await openLiveThemeRuntime.publish(document, { target: 'live', targetId: 'live', roomId: String(roomId), displayScale: 1 });
  },
  async setBlcScale(mode: string, scale: number) {
    const runtime = mode === 'blivechat' ? blivechatThemeRuntime : openLiveThemeRuntime;
    await runtime.updateScale('live', 'live', scale, setLiveNativeThemeProjection);
  },
  reference(enabled: boolean) {
    stopReference?.(); stopReference = undefined;
    if (enabled) stopReference = installCompatibleEventRenderResolver(context => context.target === 'live' && context.placement === 'main' ? blivechatThemeRuntime.resolve(context) ?? openLiveThemeRuntime.resolve(context) ?? laplaceThemeRuntime.resolve(context) : undefined);
  },
  events: () => useConnection.getState().events.length,
  async prepareGiftEffect(giftId: number, effectId: number) {
    await loadGiftEffectResources(roomId);
    const base = event();
    const gift = { ...base, id: `isolation-effect-${nextId}`, msgType: MsgType.Gift, text: '礼物特效验收',
      gift: { id: giftId, name: '特效验收礼物', count: 1, price: 30000, total: 30000, totalRmb: 30, coinType: 'gold' as const, effect: 2, effectId, icon: '/laplace/gifts/gift-fallback.png' },
      sc: undefined, guard: undefined,
      laplace: { ...base.laplace!, event: { ...base.laplace!.event, type: 'gift', id: `isolation-effect-${nextId}`, giftId, giftName: '特效验收礼物', giftAmount: 1, price: 30000, priceNormalized: 30, coinType: 'gold' } },
    } as DanmakuEvent;
    const resource = getEventEffect(gift);
    if (!resource) throw Error('官方索引未匹配到验收礼物特效');
    setEvents([...useConnection.getState().events, gift]);
    return { eventId: gift.id, resource };
  },
  async editorModels() {
    const { loadNativeMonaco } = await import('../components/nativeMonacoLoader');
    return (await loadNativeMonaco()).editor.getModels().map(model => ({ uri: model.uri.toString(), length: model.getValueLength() }));
  },
};
