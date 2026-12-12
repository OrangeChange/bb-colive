import { createDefaultEventStyleSettings } from "../eventStyleSettings.ts";
import { permissionsForOrigin, type ThemeDocument } from "./themeTypes.ts";
import {
  createDefaultNativeComponentAppearance,
  createDefaultNativeEventVisibility,
  createDefaultNativeThemeDisplaySettings,
  createDefaultNativeVisualModel,
  type NativeThemeSettings,
} from "./nativeComponentAppearance.ts";
import { NATIVE_CARD_THEME_CSS } from "./nativeCardThemeSource.generated.ts";
import { NATIVE_BUBBLE_THEME_CSS } from "./nativeBubbleThemeSource.generated.ts";
import { NATIVE_OUTLINE_THEME_CSS } from "./nativeOutlineThemeSource.generated.ts";
import { NATIVE_ORANGE_THEME_CSS } from "./nativeOrangeThemeSource.generated.ts";
import { NATIVE_SOUND_THEME_CSS } from "./nativeSoundThemeSource.generated.ts";
import { NATIVE_STICKER_THEME_CSS } from "./nativeStickerThemeSource.generated.ts";
import { normalizePriceGradient } from "./nativePriceGradient.ts";

const NATIVE_THEMES = [
  {
    id: "native-default",
    name: "原生默认",
    css: "",
    avatarSize: 24,
    version: "1.1.0",
    updatedAt: "2026-11-16",
  },
  {
    id: "native-card",
    priceGradient: () => normalizePriceGradient(undefined, "card"),
    name: "浅映卡片",
    css: NATIVE_CARD_THEME_CSS,
    avatarSize: 32,
    version: "1.1.2",
    updatedAt: "2026-12-03",
  },
  {
    id: "native-bubble",
    priceGradient: () => normalizePriceGradient(undefined, "bubble"),
    name: "轻语气泡",
    css: NATIVE_BUBBLE_THEME_CSS,
    avatarSize: 24,
    version: "1.1.2",
    updatedAt: "2026-12-03",
  },
  {
    id: "native-outline",
    priceGradient: () => additionalPriceGradient(true),
    name: "文字描边",
    css: NATIVE_OUTLINE_THEME_CSS,
    avatarSize: 24,
    version: "1.0.1",
    updatedAt: "2026-12-03",
  },
  {
    id: "native-orange",
    priceGradient: () => additionalPriceGradient(false),
    name: "橙子气泡",
    css: NATIVE_ORANGE_THEME_CSS,
    avatarSize: 24,
    version: "1.0.1",
    updatedAt: "2026-12-03",
  },
  {
    id: "native-sound",
    priceGradient: () => normalizePriceGradient(undefined, "sound"),
    name: "声轨",
    css: NATIVE_SOUND_THEME_CSS,
    avatarSize: 24,
    version: "1.0.4",
    updatedAt: "2026-12-12",
    layout: { kind: "signature", originalGift: false } as const,
  },
  {
    id: "native-sticker",
    priceGradient: () => normalizePriceGradient(undefined, "sticker"),
    name: "贴贴",
    css: NATIVE_STICKER_THEME_CSS,
    avatarSize: 24,
    version: "1.0.3",
    updatedAt: "2026-12-12",
    layout: { kind: "sticker", chatUsername: false } as const,
  },
];

function additionalPriceGradient(outline: boolean) {
  // 每档沿用主题的原始配色；两套新主题的价格方案不随软件明暗切换。
  const colors = outline
    ? [
        ["#ffe1a0", "rgba(156, 176, 218, 0.3)"],
        ["#ffe1a0", "rgba(152, 219, 255, 0.3)"],
        ["#ffe1a0", "rgba(146, 241, 241, 0.3)"],
        ["#ffe1a0", "rgba(249, 221, 128, 0.3)"],
        ["#ffe1a0", "rgba(240, 187, 101, 0.3)"],
        ["#ffe1a0", "rgba(255, 170, 146, 0.3)"],
        ["#ffe1a0", "rgba(251, 98, 98, 0.3)"],
      ]
    : [
        ["#fff", "rgb(102, 102, 102)"],
        ["#fff", "rgb(42, 96, 178)"],
        ["#fff", "rgb(66, 125, 157)"],
        ["#fff", "rgb(226, 181, 43)"],
        ["#fff", "rgb(225, 148, 67)"],
        ["#fff", "rgb(229, 77, 77)"],
        ["#fff", "rgb(147, 33, 58)"],
      ];
  return normalizePriceGradient({
    colors: {
      common: Object.fromEntries(
        colors.map(([color, background], index) => [
          `band-${index}`,
          { common: { color, background } },
        ]),
      ),
      ...(!outline
        ? {
            superchat: Object.fromEntries(
              colors.map(([, background], index) => {
                const scColor = index === 0 ? colors[1][1] : background;
                return [
                  `band-${index}`,
                  { common: { color: scColor, background: scColor } },
                ];
              }),
            ),
          }
        : {}),
    },
  });
}

export function createBuiltinNativeTheme(
  themeId: string,
): ThemeDocument<NativeThemeSettings> {
  const theme = NATIVE_THEMES.find((item) => item.id === themeId);
  if (!theme) throw new Error(`未知的内置原生主题：${themeId}`);
  return {
    themeId,
    mode: "native",
    origin: "builtin",
    metadata: {
      name: theme.name,
      author: "橙橙子君",
      version: theme.version,
      updatedAt: theme.updatedAt,
    },
    permissions: permissionsForOrigin("builtin"),
    settings: {
      ...createDefaultEventStyleSettings(),
      avatarSize: theme.avatarSize,
      display: {
        ...createDefaultNativeThemeDisplaySettings(),
        ...(theme.layout && {
          layout: { ...theme.layout },
          showAvatarFrame: false,
          showGuardIdentity: false,
          showAdminIdentity: false,
          showAnchorIdentity: false,
          showFanMedal: false,
          eventSpacing: 14,
        }),
        ...(themeId === "native-orange" ? { eventSpacing: 0 } : {}),
      },
      componentAppearance: createDefaultNativeComponentAppearance(),
      eventVisibility: createDefaultNativeEventVisibility(),
      visualModel: createDefaultNativeVisualModel(),
      ...(theme.priceGradient ? { priceGradient: theme.priceGradient() } : {}),
    },
    styles: { baseCss: theme.css, visualCss: "", customCss: "" },
    assets: [],
    revision: 1,
  };
}

export function createBuiltinNativeThemes(): ThemeDocument<NativeThemeSettings>[] {
  return NATIVE_THEMES.map((theme) => createBuiltinNativeTheme(theme.id));
}
