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
    version: "1.1.1",
    updatedAt: "2026-12-13",
  },
  {
    id: "native-card",
    priceGradient: () => normalizePriceGradient(undefined, "card"),
    name: "浮光卡片",
    css: NATIVE_CARD_THEME_CSS,
    avatarSize: 32,
    version: "1.1.12",
    updatedAt: "2026-12-13",
  },
  {
    id: "native-bubble",
    priceGradient: () => normalizePriceGradient(undefined, "bubble"),
    name: "轻语气泡",
    css: NATIVE_BUBBLE_THEME_CSS,
    avatarSize: 24,
    version: "1.1.6",
    updatedAt: "2026-12-13",
  },
  {
    id: "native-outline",
    priceGradient: () => normalizePriceGradient(undefined, "outline"),
    name: "文字描边",
    css: NATIVE_OUTLINE_THEME_CSS,
    avatarSize: 24,
    version: "1.0.6",
    updatedAt: "2026-12-13",
  },
  {
    id: "native-orange",
    priceGradient: () => normalizePriceGradient(undefined, "orange"),
    name: "橙子气泡",
    css: NATIVE_ORANGE_THEME_CSS,
    avatarSize: 24,
    version: "1.0.7",
    updatedAt: "2026-12-13",
  },
  {
    id: "native-sound",
    priceGradient: () => normalizePriceGradient(undefined, "sound"),
    name: "余音线稿",
    css: NATIVE_SOUND_THEME_CSS,
    avatarSize: 24,
    version: "1.0.9",
    updatedAt: "2026-12-13",
    layout: { kind: "signature", originalGift: false } as const,
  },
  {
    id: "native-sticker",
    priceGradient: () => normalizePriceGradient(undefined, "sticker"),
    name: "手帐贴纸",
    css: NATIVE_STICKER_THEME_CSS,
    avatarSize: 24,
    version: "1.0.8",
    updatedAt: "2026-12-13",
    layout: { kind: "sticker", chatUsername: false } as const,
  },
];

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
