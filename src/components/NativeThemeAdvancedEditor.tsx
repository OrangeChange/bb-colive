import { recordCodeHistory } from '../diagnostics/themeHistoryDiagnostics';
import { Input } from "./shadcn/input";
import { Button } from "./shadcn/button";
import { useUiLanguage } from "../i18n/react.ts";
import { uiText } from "../i18n/index.ts";
import { Copy, Check, Trash2, ListOrdered, Download, ChevronDown, Plus, Images } from "lucide-react";
import { ThemeActionMenu } from "./ThemeActionMenu.tsx";
import { notifyWorkspace } from "./WorkspaceNotice.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ThemeAssetReference, ThemeDocument } from "../themes/themeTypes.ts";
import { NativeCssCodeEditor, type NativeCssCodeEditorHandle } from "./NativeCssCodeEditor.tsx";
import postcss from "postcss";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import type { NativeThemeCssExportScope } from "../themes/themeCssExport.ts";
import { commitFormattedCss, handleCssFormatError } from "./nativeCssFormatting.ts";

import { Dialog, DialogContent, DialogTitle } from "./shadcn/dialog";
import { findThemeAssetUsages, isLocalUserThemeAsset, themeAssetExample, themeAssetFontAlias, themeAssetInsertValue } from "../themes/themeAssetPresentation.ts";

export function NativeThemeAdvancedEditor({ active = true, document, baseCss, onBaseCssChange, visualCss, customCss, cssMessage, cssMessageKind = "error", onCustomCssChange, onVisualCssChange, onSave, onExportCss, onAddAsset, onRemoveAsset, onReplaceAsset, assetPreviewUrls }: { active?: boolean; document: ThemeDocument; baseCss: string; onBaseCssChange: (css: string) => void; visualCss: string; customCss: string; cssMessage: string; cssMessageKind?: "error" | "notice"; onCustomCssChange: (css: string) => void; onVisualCssChange: (css: string) => string; onSave: () => void; onExportCss: (scope: NativeThemeCssExportScope) => void; onAddAsset: () => void; onRemoveAsset: (assetId: string) => void; onReplaceAsset?: (assetId: string) => void; assetPreviewUrls?: ReadonlyMap<string, string> }) {
  const uiLanguage = useUiLanguage();
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [assetMessage, setAssetMessage] = useState("");
  const [fontAliases, setFontAliases] = useState<Record<string, string>>({});
  const userAssets = document.assets.filter(isLocalUserThemeAsset);
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); notifyWorkspace(uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor.copy")); }
    catch { setAssetMessage(uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor.copy2")); }
  };
  const [assetRemoval, setAssetRemoval] = useState<{asset: ThemeAssetReference; description: string} | null>(null);
  const remove = (asset: ThemeAssetReference) => {
    const usages = findThemeAssetUsages({ ...document.styles, visualCss, customCss }, asset);
    const names = { baseCss: uiText("nativeThemeAdvancedEditor.remove.names.baseCss"), visualCss: uiText("nativeThemeAdvancedEditor.remove.names.visualCss"), customCss: uiText("nativeThemeAdvancedEditor.remove.names.customCss") };
    const impact = usages.length ? uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor.remove.impact", { length: usages.length, value: usages.map(item => uiText("nativeThemeAdvancedEditor.remove.impact.value", { value: names[item.layer], line: item.line, context: item.context })).join("\n") }) : uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor.remove.impact2");
    setAssetRemoval({asset,description:uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor.remove", { name: asset.name, path: asset.path, impact })});
  };
  const [layer, setLayer] = useState<"visual" | "custom">("custom");
  const [showBase, setShowBase] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const [formatting, setFormatting] = useState(false);
  const [formatError, setFormatError] = useState("");
  const [clearLayer, setClearLayer] = useState<"visual" | "custom" | null>(null);
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); clearTimeout(copyTimer.current); copyTimer.current = setTimeout(() => setCopied(false), 1500); }
    catch { notifyWorkspace(uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor.copyCode")); }
  };
  const editor = useRef<NativeCssCodeEditorHandle>(null);
  const diagnosticEditorId = useRef(crypto.randomUUID());
  const text = showBase ? baseCss : layer === "visual" ? visualCss : customCss;
  const changeText = showBase ? onBaseCssChange : layer === "visual" ? onVisualCssChange : onCustomCssChange;
  const syntaxError = useMemo(() => {
    if (!text.trim()) return "";
    try { postcss.parse(text); return ""; }
    catch (error) { return error instanceof Error ? error.message : uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor.syntaxError"); }
  }, [text, uiLanguage]);
  const format = async () => {
    if (formatting) return;
    setFormatting(true);
    setFormatError("");
    const requestedLayer = showBase ? "base" : layer;
    const requestedText = text;
    try {
      const [{ format: prettierFormat }, postcssPlugin] = await Promise.all([import("prettier/standalone"), import("prettier/plugins/postcss")]);
      await commitFormattedCss(requestedLayer, requestedText, (source) => prettierFormat(source, { parser: "css", plugins: [postcssPlugin.default] }), (targetLayer, formatted) => {
        const change = targetLayer === "base" ? onBaseCssChange : targetLayer === "visual" ? onVisualCssChange : onCustomCssChange;
        const replaced = editor.current?.replaceDocument(`${document.themeId}:${targetLayer}`, formatted);
        change(formatted);
        if (replaced) requestAnimationFrame(() => editor.current?.focus());
      });
    } catch (error) {
      setFormatError(handleCssFormatError(requestedLayer, error, (targetLayer, line, column) => {
        if (targetLayer === "base") setShowBase(true);
        else { setShowBase(false); setLayer(targetLayer); }
        requestAnimationFrame(() => editor.current?.goToLine(line, column));
      }));
    } finally {
      setFormatting(false);
    }
  };
  const lastAssetCount = useRef(userAssets.length);
  useEffect(() => { if (userAssets.length > lastAssetCount.current) setAssetsOpen(true); lastAssetCount.current = userAssets.length; }, [userAssets.length]);
  const message = formatError || syntaxError || cssMessage;
  return <div className="native-advanced-editor">
    {clearLayer && <ConfirmDialog title={uiText("nativeThemeAdvancedEditor.title", { value: clearLayer === "visual" ? uiText("nativeThemeAdvancedEditor.title.value") : uiText("nativeThemeAdvancedEditor.title.value2") })} description={uiText("nativeThemeAdvancedEditor.description")} confirmLabel={uiText("common.clear")} confirmTone="danger" onCancel={() => setClearLayer(null)} onConfirm={() => {
      if (clearLayer === layer && !showBase) editor.current?.clear();
      if (clearLayer === "visual") onVisualCssChange(""); else onCustomCssChange("");
      setFormatError("");
    }} />}
    {assetRemoval && <ConfirmDialog title={uiText("common.remove")} description={assetRemoval.description} confirmLabel={uiText("common.remove")} confirmTone="danger" onCancel={()=>setAssetRemoval(null)} onConfirm={()=>onRemoveAsset(assetRemoval.asset.id)} />}
    <Dialog open={assetsOpen} onOpenChange={setAssetsOpen}><DialogContent asChild showCloseButton={false} aria-describedby={undefined} className="max-w-none p-0 gap-0"><section className="theme-transfer-panel native-asset-panel">
      <header><DialogTitle asChild><h3>{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor")}</h3></DialogTitle><Button variant="outline" type="button" className="native-theme-asset-action" onClick={() => setAssetsOpen(false)}>{uiText("common.close")}</Button></header>
      <div className="theme-transfer-body native-asset-body">
        {!userAssets.length && <div className="ui-empty-state">{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor2")}</div>}
        {userAssets.map(asset => <article className="native-asset-card" key={asset.id}>
          <div className="native-asset-heading">{asset.mediaType.startsWith("image/") && (assetPreviewUrls?.get(asset.path) ? <img className="native-asset-thumbnail" src={assetPreviewUrls.get(asset.path)} alt={asset.name} /> : <span className="native-asset-thumbnail">{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor3")}</span>)}<div><strong>{asset.name}</strong><code>{asset.path}</code></div></div>
          {!asset.mediaType.startsWith("image/") && <label className="native-asset-alias">{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor4")}<Input value={fontAliases[asset.id] ?? themeAssetFontAlias(asset)} onChange={event => setFontAliases(current => ({ ...current, [asset.id]: event.target.value }))} /></label>}
          <div className="native-asset-actions"><Button variant="outline" type="button" className="native-theme-asset-action" onClick={() => void copy(themeAssetInsertValue(asset, fontAliases[asset.id]))}>{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor5")}</Button><Button variant="outline" type="button" className="native-theme-asset-action" onClick={() => { if (editor.current?.insertText(themeAssetInsertValue(asset, fontAliases[asset.id]))) { setAssetsOpen(false); requestAnimationFrame(() => editor.current?.focus()); } else setAssetMessage(uiText("nativeThemeAdvancedEditor.onClick")); }}>{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor6")}</Button><Button variant="outline" type="button" className="native-theme-asset-action" onClick={() => void copy(themeAssetExample(asset, fontAliases[asset.id]))}>{asset.mediaType.startsWith("image/") ? uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor7") : uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor8")}</Button><Button variant="outline" type="button" className="native-theme-asset-action" disabled={!onReplaceAsset} title={onReplaceAsset ? uiText("nativeThemeAdvancedEditor.title2") : uiText("nativeThemeAdvancedEditor.title3")} onClick={() => onReplaceAsset?.(asset.id)}>{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor9")}</Button><Button variant="outline" type="button" className="native-theme-asset-action" onClick={() => remove(asset)}>{uiText("common.remove")}</Button></div>
          <pre className="native-asset-example">{themeAssetExample(asset, fontAliases[asset.id])}</pre>
        </article>)}
        {assetMessage && <p role="status">{assetMessage}</p>}
      </div>
    </section></DialogContent></Dialog>
    <div className="native-advanced-tabs">{([ ["visual", uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor10")], ["custom", uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor11")] ] as const).map(([id, label]) => <Button variant="outline" type="button" className={!showBase && layer === id ? "is-active" : ""} onClick={() => {setShowBase(false);setLayer(id);}} key={id}>{label}</Button>)}<div className="native-theme-asset-tools"><Button variant="outline" type="button" className="native-theme-asset-action" onClick={onAddAsset}><Plus size={16} aria-hidden="true" />{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor12")}</Button>{userAssets.length > 0 && <Button variant="outline" type="button" className="native-theme-asset-action" onClick={() => { setAssetMessage(""); setAssetsOpen(true); }}><Images size={16} aria-hidden="true" />{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor")}</Button>}</div><div className="native-css-export"><Button variant="ghost" type="button" className="settings-icon-action" title={copied ? uiText("nativeThemeAdvancedEditor.title4") : uiText("nativeThemeAdvancedEditor.title5")} aria-label={copied ? uiText("nativeThemeAdvancedEditor.aria_label2") : uiText("nativeThemeAdvancedEditor.aria_label3")} onClick={() => void copyCode()}>{copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}</Button><Button variant="ghost" type="button" className="settings-icon-action theme-code-clear" title={uiText("nativeThemeAdvancedEditor.title6")} aria-label={uiText("nativeThemeAdvancedEditor.aria_label4")} disabled={showBase || !text} onClick={() => setClearLayer(layer)}><Trash2 size={16} aria-hidden="true" /></Button><Button variant="outline" type="button" className="native-theme-asset-action" aria-pressed={showBase} onClick={()=>setShowBase(value=>!value)}>{showBase ? uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor13") : uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor14")}</Button><Button variant="outline" type="button" disabled={formatting} onClick={() => void format()}><ListOrdered size={16} aria-hidden="true" />{formatting ? uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor15") : uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor16")}</Button><ThemeActionMenu label={uiText("nativeThemeAdvancedEditor.label")} className="theme-css-export-action" items={([
        ["complete", uiText("nativeThemeAdvancedEditor.items")], ["base-visual", uiText("nativeThemeAdvancedEditor.items2")], ["visual", uiText("nativeThemeAdvancedEditor.items3")], ["custom", uiText("nativeThemeAdvancedEditor.items4")]
      ] as const).map(([scope, label]) => ({ label, action: () => onExportCss(scope) }))}><Download size={16} aria-hidden="true" />{uiText("nativeThemeAdvancedEditor.NativeThemeAdvancedEditor17")}<ChevronDown size={14} aria-hidden="true" /></ThemeActionMenu></div></div>
    {showBase && <p className="native-css-notice">{uiText("nativeThemeAdvancedEditor.basePreviewNotice")}</p>}
    {message && <p className={formatError || syntaxError || cssMessageKind !== "notice" ? "native-css-error" : "native-css-notice"} role="status">{message}</p>}
    <NativeCssCodeEditor active={active} ref={editor} documentKey={`${document.themeId}:${showBase ? "base" : layer}`} label={showBase ? uiText("nativeThemeAdvancedEditor.label2") : `${layer === "visual" ? uiText("nativeThemeAdvancedEditor.label3") : uiText("nativeThemeAdvancedEditor.label4")} CSS`} readOnly={false} value={text} onChange={changeText} onHistoryChange={(action,value,revision)=>recordCodeHistory(action,value,{requestId:diagnosticEditorId.current,revision,mode:document.mode,layer:showBase?'base':layer})} onSave={()=>{if(!showBase)onSave();}} onFormat={()=>void format()} onCopy={() => void copyCode()} onClear={() => {if(!showBase)setClearLayer(layer);}} />
  </div>;
}
