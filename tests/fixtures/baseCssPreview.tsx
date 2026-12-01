import React, {useState} from "react";
import {createRoot} from "react-dom/client";
import {mockIPC, mockWindows} from "@tauri-apps/api/mocks";
import {NativeThemeEditor} from "../../src/components/NativeThemeEditor";
import {CompatibleThemeEditor} from "../../src/components/CompatibleThemeEditor";
import {getCompatibleThemeEditingSurface} from "../../src/components/CompatibleThemePreview";
import {createBuiltinNativeTheme} from "../../src/themes/nativeBuiltinThemes";
import {createCompatibleThemeModeAdapter} from "../../src/themes/themeModeAdapters";
import {DEFAULT_EVENT_DISPLAY_PREFERENCES} from "../../src/eventDisplaySettings";
import type {ThemeDocument} from "../../src/themes/themeTypes";
import "../../src/compat/laplace/register";
import "../../src/shadcn.css";

mockWindows("main");
mockIPC(() => null);
const compatible = new URLSearchParams(location.search).get("mode") === "laplace";
const initial = compatible ? createCompatibleThemeModeAdapter("laplace").createBuiltinTheme() : createBuiltinNativeTheme("native-default");
const writes: ThemeDocument[] = [];
function Fixture() {
  const [document, setDocument] = useState(initial);
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(true);
  const [previewTarget, setPreviewTarget] = useState<HTMLElement | null>(null);
  (window as any).baseCssAcceptance = {document, writes, original: initial.styles.baseCss};
  const props = {
    active, document, previewDocument: document,
    visualCss: document.styles.visualCss, customCss: document.styles.customCss, cssMessage: "",
    previewTarget, fontFamilyOptions: [], onOpenFonts() {},
    onSettingsChange: (settings: ThemeDocument["settings"]) => setDocument(d => ({...d, settings})),
    onCustomCssChange: (customCss: string) => setDocument(d => ({...d, styles: {...d.styles, customCss}})),
    onVisualCssChange: (visualCss: string) => {setDocument(d => ({...d, styles: {...d.styles, visualCss}})); return "";},
    onBack: () => setOpen(false), onEditMetadata() {},
    onSave: () => {writes.push(structuredClone(document));},
    onSaveAs: () => {writes.push(structuredClone(document));},
    onApply: () => {writes.push(structuredClone(document));},
    onExportCss: () => {writes.push(structuredClone(document));},
    onAddAsset() {}, onRemoveAsset() {}, assetPreviewUrls: new Map<string, string>(),
  };
  const surface = compatible ? getCompatibleThemeEditingSurface("laplace")! : null;
  return <>
    <button onClick={() => setOpen(true)}>重新编辑</button>
    <button onClick={() => setActive(value => !value)}>切换编辑器可见状态</button>
    <div style={{display: "flex", height: "95vh"}}>
      <section style={{flex: 1, minWidth: 0}} hidden={!active}>{open && (surface
        ? <CompatibleThemeEditor {...props} capability={surface.capability} renderer={surface.renderer} composeCss={surface.composeCss}/>
        : <NativeThemeEditor {...props} visualCssControlled={[]} previewHeaderTarget={null} previewGeometry={null} displayPreferences={DEFAULT_EVENT_DISPLAY_PREFERENCES}/>)}</section>
      <aside ref={setPreviewTarget} style={{width: 400, minWidth: 400}}/>
    </div>
  </>;
}
createRoot(document.getElementById("root")!).render(<Fixture/>);
