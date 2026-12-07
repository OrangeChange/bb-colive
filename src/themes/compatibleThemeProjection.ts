import type { ThemeDocument } from './themeTypes.ts';
import type { NativeThemeProjection } from './nativeThemeProjection.ts';
import { compatibleFallbackDisplay } from './compatThemeSettings.ts';
import { createDefaultEventStyleSettings } from '../eventStyleSettings.ts';
import { createDefaultNativeThemeDisplaySettings } from './nativeComponentAppearance.ts';
import { renderManagedNativeCss } from './nativeManagedCss.ts';

export function projectCompatibleTheme(document: ThemeDocument, context: {displayScale:number}): NativeThemeProjection {
  if (document.mode === 'native') throw new Error('主题不是兼容样式');
  const display = document.mode === 'laplace' ? {
    ...createDefaultNativeThemeDisplaySettings(),
    showTimestamp: document.settings.showTimestamp === true,
    maskUsername: document.settings.maskUsername === true,
  } : compatibleFallbackDisplay(document.mode, document.settings);
  const settings = document.mode === 'laplace' ? createDefaultEventStyleSettings() : {...createDefaultEventStyleSettings(),display};
  return {settings,display,scheme:'common',visual:{},css:document.mode === 'laplace' ? '' : renderManagedNativeCss(settings),displayScale:context.displayScale};
}
