import {readFile,writeFile} from 'node:fs/promises';
const defaultTheme=(await readFile(new URL('../src/themes/nativeDefaultTheme.css',import.meta.url),'utf8')).replaceAll('\r\n','\n');
await writeFile(new URL('../src/themes/nativeDefaultThemeSource.generated.ts',import.meta.url),`export const NATIVE_DEFAULT_THEME_CSS = ${JSON.stringify(defaultTheme)};\n`);
const source=(await readFile(new URL('../src/themes/nativeCardTheme.css',import.meta.url),'utf8')).replaceAll('\r\n','\n');
await writeFile(new URL('../src/themes/nativeCardThemeSource.generated.ts',import.meta.url),`export const NATIVE_CARD_THEME_CSS = ${JSON.stringify(source)};\n`);
const bubble=(await readFile(new URL('../src/themes/nativeBubbleTheme.css',import.meta.url),'utf8')).replaceAll('\r\n','\n');
await writeFile(new URL('../src/themes/nativeBubbleThemeSource.generated.ts',import.meta.url),`export const NATIVE_BUBBLE_THEME_CSS = ${JSON.stringify(bubble)};\n`);

const {scopeThemeCss}=await import("../src/themes/themeCssScope.ts");
const foundation=(await readFile(new URL("../src/eventStyle.css",import.meta.url),"utf8")).replaceAll("\r\n","\n");
await writeFile(new URL("../src/themes/nativeDefaultStyle.generated.css",import.meta.url),scopeThemeCss(foundation,".theme-surface"));

for (const [file, constant] of [["nativeOutlineTheme", "NATIVE_OUTLINE_THEME_CSS"], ["nativeOrangeTheme", "NATIVE_ORANGE_THEME_CSS"], ["nativeSoundTheme", "NATIVE_SOUND_THEME_CSS"], ["nativeStickerTheme", "NATIVE_STICKER_THEME_CSS"]]) {
  const css = (await readFile(new URL(`../src/themes/${file}.css`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");
  await writeFile(new URL(`../src/themes/${file}Source.generated.ts`, import.meta.url), `export const ${constant} = ${JSON.stringify(css)};\n`);
}

const {compileNativeWidthQueries}=await import("../src/themes/nativeWidthQueries.ts");
await writeFile(new URL("../src/themes/nativeWidthRuntime.generated.css",import.meta.url),scopeThemeCss(compileNativeWidthQueries(foundation),".theme-surface"));
