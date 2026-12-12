import safeParse from 'postcss-safe-parser';
import { NATIVE_ORANGE_THEME_CSS } from './nativeOrangeThemeSource.generated.ts';
import { uiText } from "../i18n/index.ts";
import { MsgType, type DanmakuEvent } from '../protocol/types.ts';
import { stickyDisplayAmount } from '../windows/stickyEventModel.ts';

export type PriceGradientKind = 'normal' | 'blind' | 'superchat';
export type PriceGradientScope = PriceGradientKind | 'common';
export type PriceGradientScheme = 'common' | 'light' | 'dark';
export type PriceGradientProperty = 'color' | 'background';
export interface PriceBand { id: string; min: number; paletteIndex?: number }
type Colors = Partial<Record<PriceGradientProperty, string>>;
export interface NativePriceGradient {
  preset: keyof typeof THEME_PRICE_PALETTES | 'orange';
  nextCustomId: number;
  types: Record<PriceGradientKind, boolean>;
  bands: PriceBand[];
  colors: Partial<Record<PriceGradientScope, Record<string, Partial<Record<PriceGradientScheme, Colors>>>>>;
}

/** B站 SuperChat/config：价格、卡片浅底、底部主色、金额块背景。 */
export const OFFICIAL_SC_PALETTE = [
  [30, '#EDF5FF', '#2A60B2', '#7497CD'],
  [50, '#DBFFFD', '#427D9E', '#7DA4BD'],
  [100, '#FFF1C5', '#E2B52B', '#ECCF75'],
  [500, '#FFEAD2', '#E09443', '#E8AF79'],
  [1000, '#FFE7E4', '#E54D4D', '#EE8B8B'],
  [2000, '#FFD8D8', '#AB1A32', '#C86A7A'],
] as const;
const KINDS: PriceGradientKind[] = ['normal', 'blind', 'superchat'];
const DEFAULT_BANDS: PriceBand[] = [0, ...OFFICIAL_SC_PALETTE.map(row=>row[0])].map((min,index)=>({id:`band-${index}`,min}));
const stickerColors = [
  ["#99435a", "#ffe2e4"],
  ["#365996", "#dceaff"],
  ["#1f6b70", "#d0f3ec"],
  ["#895412", "#fff0c1"],
  ["#9a4314", "#ffdebd"],
  ["#a23243", "#ffced0"],
  ["#89245f", "#ffc4e2"],
] as const;

/** 每档依次为文字主色与底色。 */
const defaultPalette = {
  light: [
    ["rgb(61, 83, 114)","rgba(156, 176, 218, 0.3)"],
    ["rgb(29, 91, 171)","rgba(152, 219, 255, 0.3)"],
    ["rgb(33, 115, 126)","rgba(146, 241, 241, 0.3)"],
    ["rgb(156, 128, 17)","rgba(249, 221, 128, 0.3)"],
    ["rgb(176, 89, 8)","rgba(240, 187, 101, 0.3)"],
    ["rgb(193, 61, 41)","rgba(255, 170, 146, 0.3)"],
    ["rgb(159, 19, 85)","rgba(251, 98, 98, 0.3)"],
  ],
  dark: [
    ["rgb(160, 185, 221)","rgba(82, 99, 134, 0.3)"],
    ["rgb(170, 205, 255)","rgba(70, 124, 152, 0.3)"],
    ["rgb(140, 217, 229)","rgba(51, 130, 131, 0.3)"],
    ["rgb(230, 201, 105)","rgba(137, 115, 35, 0.3)"],
    ["rgb(254, 185, 140)","rgba(149, 108, 34, 0.3)"],
    ["rgb(255, 182, 167)","rgba(194, 125, 106, 0.3)"],
    ["rgb(255, 177, 200)","rgba(176, 85, 82, 0.3)"],
  ],
} as const;
const outlineColors = defaultPalette.light.map(([, background]) => ['#ffe1a0', background] as const);
const THEME_PRICE_PALETTES = {
  default: defaultPalette,
  outline: { light: outlineColors, dark: outlineColors },
  sticker: { light: stickerColors, dark: stickerColors },
  sound: {
    light: [
      ["#76512b", "#fff7e9"],
      ["#2d5b93", "#edf5ff"],
      ["#176b70", "#e4f8f4"],
      ["#855908", "#fff4cf"],
      ["#9f4716", "#ffecd6"],
      ["#b33430", "#ffe7df"],
      ["#972350", "#ffe1ed"],
    ],
    dark: [
      ["#ffdb98", "#272331"],
      ["#a3cfff", "#132741"],
      ["#8de6dd", "#102e35"],
      ["#ffdf81", "#342a18"],
      ["#ffbd85", "#37251d"],
      ["#ff9e91", "#3d1c26"],
      ["#ff9cc7", "#381a31"],
    ],
  },
  card: {
    light: [
      ["rgb(65, 83, 108)","rgb(255, 254, 250)"],
      ["rgb(45, 93, 157)","rgb(255, 254, 250)"],
      ["rgb(53, 113, 122)","rgb(255, 254, 250)"],
      ["rgb(125, 103, 21)","rgb(255, 254, 250)"],
      ["rgb(154, 84, 31)","rgb(255, 254, 250)"],
      ["rgb(177, 67, 50)","rgb(255, 254, 250)"],
      ["rgb(148, 43, 86)","rgb(255, 254, 250)"],
    ],
    dark: [
      ["rgb(158, 178, 208)","rgb(50, 51, 56)"],
      ["rgb(170, 198, 239)","rgb(50, 51, 56)"],
      ["rgb(147, 208, 218)","rgb(50, 51, 56)"],
      ["rgb(219, 195, 120)","rgb(50, 51, 56)"],
      ["rgb(239, 182, 146)","rgb(50, 51, 56)"],
      ["rgb(252, 176, 159)","rgb(50, 51, 56)"],
      ["rgb(240, 176, 194)","rgb(50, 51, 56)"],
    ],
  },
  bubble: {
    light: [
      ["rgb(62, 83, 112)","rgb(234, 239, 248)"],
      ["rgb(34, 92, 167)","rgb(227, 241, 249)"],
      ["rgb(40, 114, 125)","rgb(224, 243, 243)"],
      ["rgb(126, 102, 3)","rgb(244, 239, 220)"],
      ["rgb(160, 80, 6)","rgb(249, 237, 219)"],
      ["rgb(188, 55, 35)","rgb(255, 232, 225)"],
      ["rgb(156, 28, 85)","rgb(244, 200, 200)"],
    ],
    dark: [
      ["rgb(158, 182, 216)","rgb(56, 64, 80)"],
      ["rgb(169, 202, 249)","rgb(47, 70, 83)"],
      ["rgb(141, 213, 224)","rgb(41, 73, 73)"],
      ["rgb(225, 198, 108)","rgb(75, 66, 34)"],
      ["rgb(248, 183, 140)","rgb(81, 63, 33)"],
      ["rgb(245, 164, 148)","rgb(102, 66, 55)"],
      ["rgb(249, 175, 197)","rgb(94, 53, 51)"],
    ],
  },
} as const;

export function normalizePriceGradient(value?: unknown, preset: NativePriceGradient['preset'] = 'default'): NativePriceGradient {
  const source = value && typeof value==='object' ? value as Partial<NativePriceGradient> : {};
  const candidates = Array.isArray(source.bands) && source.bands.length ? source.bands : DEFAULT_BANDS;
  const bands = candidates.filter(b=>b && /^[a-zA-Z][\w-]*$/.test(b.id) && Number.isFinite(b.min) && b.min>=0)
    .map(b=>({
      id: b.id,
      min: Math.round(b.min*100)/100,
      ...(b.paletteIndex !== undefined && DEFAULT_BANDS[b.paletteIndex] && { paletteIndex: b.paletteIndex }),
    })).sort((a,b)=>a.min-b.min)
    .filter((b,i,all)=>all.findIndex(x=>x.min===b.min)===i && all.findIndex(x=>x.id===b.id)===i);
  if (!bands.length || bands[0].min!==0) bands.unshift({id:'base',min:0});
  const usedCustomIds=bands.map(b=>b.id.match(/^custom-(\d+)$/)).filter(Boolean).map(m=>Number(m![1])+1);
  const nextCustomId=Math.max(0,Number.isInteger(source.nextCustomId)?source.nextCustomId!:0,...usedCustomIds);
  const palette = source.preset && (source.preset === 'orange' || Object.keys(THEME_PRICE_PALETTES).includes(source.preset)) ? source.preset : preset;
  return {nextCustomId,preset:palette,types:Object.fromEntries(KINDS.map(k=>[k,source.types?.[k]!==false])) as NativePriceGradient['types'],bands,colors:structuredClone(source.colors??{})};
}
// 橙子气泡直接用 CSS 着色。这里只读取色板供取色器和新增档位使用。
function orangeBackgrounds(css: string) {
  const colors = new Map<string, string>();
  safeParse(css).walkRules(rule => {
    const match = rule.selector.match(/^\.price-tier-([\w-]+)$/);
    if (match) rule.walkDecls('--bg1', decl => { colors.set(match[1], decl.value); });
  });
  return colors;
}
const orangeDefaults = orangeBackgrounds(NATIVE_ORANGE_THEME_CSS);

export function setPriceBandMin(value: NativePriceGradient, id: string, min: number): NativePriceGradient {
  const model = normalizePriceGradient(value);
  const band = model.bands.find(b=>b.id===id);
  if (band) {
    if (!DEFAULT_BANDS.some(b=>b.id===id)) band.paletteIndex ??= paletteIndex(band);
    band.min = min;
  }
  return normalizePriceGradient(model);
}
export function addPriceBand(value: NativePriceGradient): NativePriceGradient {
  const model=normalizePriceGradient(value);
  return {...model,nextCustomId:model.nextCustomId+1,bands:[...model.bands,{id:`custom-${model.nextCustomId}`,min:Math.max(...model.bands.map(b=>b.min))+100}]};
}
export function priceBandLabel(band: PriceBand): string {
  if(band.min===0)return uiText("priceBands.base");
  return band.id.startsWith('band-')?uiText("priceBands.number", { number: band.id.slice(5) }):band.id.startsWith('custom-')?uiText("priceBands.custom", { number: Number(band.id.slice(7)) + 1 }):band.id;
}
export function themePriceGradient(value: unknown, baseCss: string): NativePriceGradient {
  return normalizePriceGradient(value, legacyThemePreset(baseCss));
}

// 旧版另存的卡片和气泡未记录预设，沿用它们原来的配色。
export function legacyThemePreset(baseCss: string): NativePriceGradient['preset'] {
  if (baseCss.includes('--bubble-surface')) return 'bubble';
  if (baseCss.includes('--card-surface')) return 'card';
  return 'default';
}
export function priceGradientKind(event: DanmakuEvent): PriceGradientKind | undefined {
  if(event.msgType===MsgType.SuperChat)return 'superchat';
  if(event.msgType===MsgType.Gift && !event.gift?.isFree && event.gift?.coinType!=='silver')return event.gift?.blindGiftName?'blind':'normal';
}
export function priceBandForEvent(event: DanmakuEvent, model: NativePriceGradient): PriceBand | undefined {
  if(!priceGradientKind(event))return;
  const value=stickyDisplayAmount(event);
  if(value===undefined)return;
  return [...model.bands].reverse().find(b=>value>=b.min);
}
export function priceGradientClass(event: DanmakuEvent, value: unknown, enabled: boolean): string {
  const model=normalizePriceGradient(value),kind=priceGradientKind(event),band=priceBandForEvent(event,model);
  return band && kind ? `price-tier-${band.id}${enabled && model.types[kind]?' price-gradient-active':''}` : '';
}
function priceOverride(model: NativePriceGradient, kind: PriceGradientScope, id: string, scheme: PriceGradientScheme, property: PriceGradientProperty) {
  const own=model.colors[kind]?.[id],common=model.colors.common?.[id];
  return own?.[scheme]?.[property] ?? own?.common?.[property] ?? common?.[scheme]?.[property] ?? common?.common?.[property];
}

// 改起点只改变金额区间，内置档按编号取色，自定义档保留调整前的配色。
function paletteIndex(band: PriceBand) {
  const index = DEFAULT_BANDS.findIndex(b=>b.id===band.id);
  if (index >= 0) return index;
  return band.paletteIndex ?? DEFAULT_BANDS.filter(b=>b.min<=band.min).length-1;
}

export function priceBandColor(model: NativePriceGradient, kind: PriceGradientScope, id: string, scheme: PriceGradientScheme, property: PriceGradientProperty, baseCss = NATIVE_ORANGE_THEME_CSS): string {
  const value = priceOverride(model,kind,id,scheme,property);
  if (value !== undefined) return value;
  const band = model.bands.find(b=>b.id===id) ?? model.bands[0];
  const slot = paletteIndex(band);
  if (model.preset === 'orange') {
    if (property === 'color' && kind !== 'superchat') return '#fff';
    const colors = baseCss === NATIVE_ORANGE_THEME_CSS ? orangeDefaults : orangeBackgrounds(baseCss);
    return colors.get(id) ?? colors.get(DEFAULT_BANDS[slot].id) ?? orangeDefaults.get(DEFAULT_BANDS[slot].id)!;
  }
  const palette=THEME_PRICE_PALETTES[model.preset][scheme==='dark'?'dark':'light'][slot];
  return palette[property==='color'?0:1];
}
export function setPriceBandColor(value: NativePriceGradient, kind: PriceGradientScope, id: string, scheme: PriceGradientScheme, property: PriceGradientProperty, color: string | undefined): NativePriceGradient {
  const model=normalizePriceGradient(value);
  const scopes=model.colors[kind]??={},band=scopes[id]??={},colors=band[scheme]??={};
  if(color===undefined)delete colors[property];else colors[property]=color;
  return model;
}
export function renderPriceGradientCss(value: unknown, enabled: boolean): string {
  if(!enabled)return '';
  const model=normalizePriceGradient(value),rules:string[]=[];
  for(const kind of ['common',...KINDS] as const)for(const band of model.bands)for(const scheme of ['light','dark'] as const){
    const own=model.colors[kind]?.[band.id];
    const themeColors = model.preset === 'orange' && orangeDefaults.has(band.id);
    const properties = (['background','color'] as const).filter(p => {
      if (kind === 'common' && !themeColors) return true;
      if (model.preset === 'orange' && !themeColors && kind === 'superchat' && p === 'color') return true;
      return own?.[scheme]?.[p] !== undefined || own?.common?.[p] !== undefined || scheme === 'dark' && own?.light?.[p] !== undefined;
    });
    if(!properties.length)continue;
    const cssValue = (property: PriceGradientProperty) => {
      // 只有浅色覆盖时，深色回到主题层，避免把浅色值带进深色模式。
      if (themeColors && priceOverride(model,kind,band.id,scheme,property) === undefined) return 'revert-layer';
      return priceBandColor(model,kind,band.id,scheme,property);
    };
    const category=kind==='common'?'':`.${kind==='superchat'?'type-superchat':`gift-${kind}`}`;
    const root=`${scheme==='dark'?'.dark ':''}.event${category}.price-gradient-active.price-tier-${band.id}`;
    rules.push(`/* ${band.min}元起 · ${scheme==='dark'?'深色':'浅色'}${kind==='common'?'':` · ${kind}`} */\n${root} {\n${properties.map(p=>`  --${p==='background'?'price-tier-background-color':'price-color'}: ${cssValue(p)};`).join('\n')}\n}`);
  }
  rules.push('.event.price-gradient-active {\n  background: var(--event-background, var(--price-gradient-background, var(--price-tier-background-color)));\n}',
    '.event.price-gradient-active .price:not(.blind-price) {\n  color: var(--price-color);\n}');
  return rules.join('\n\n');
}
