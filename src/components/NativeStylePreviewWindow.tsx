import { listen } from "@tauri-apps/api/event";
import { ObsCanvas } from "../obs/ObsCanvas.tsx";
import { randomCanvas } from "../obs/obsCanvasSize.ts";
import { useUiLanguage } from "../i18n/react.ts";
import { uiText } from "../i18n/index.ts";
import { createPreviewResourceReceiver } from "../preview/stylePreviewResources.ts";
import { useEffect, useState } from "react";
import { flushSync } from 'react-dom';
import { StylePreviewContent } from "./StylePreviewContent.tsx";
import {
  PREVIEW_IMAGE,
  announceNativeStylePreviewReady,
  listenNativeStylePreviewUpdates,
} from "../windows/nativeStylePreviewBridge.ts";
import type { StylePreviewSnapshot } from "../preview/stylePreviewState.ts";
import { applyPreviewMessage } from "../preview/stylePreviewProtocol.ts";
import { applyThemeToDocument } from "../theme.ts";
import "./nativeThemeEditor.css";
export function NativeStylePreviewWindow() {
  useUiLanguage();
  const [{ image: reference, editing }, setReference] = useState({ image: "", editing: false });
  const [state, setState] = useState<StylePreviewSnapshot | null>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let active = true;
    const image = listen<{ image: string; editing: boolean }>(PREVIEW_IMAGE, event => setReference(event.payload));
    const decode = createPreviewResourceReceiver();
    void listenNativeStylePreviewUpdates((value) => {
      if (active)
        flushSync(() => setState((previous) => applyPreviewMessage(previous, decode(value))));
    }).then((unlisten) => {
      stop = unlisten;
      if (!active) unlisten();
      else void image.then(() => active && void announceNativeStylePreviewReady());
    });
    return () => {
      active = false;
      stop?.();
      void image.then(off => off());
    };
  }, []);
  useEffect(() => {
    if (state) applyThemeToDocument(state.palette, state.scheme, state.customColor);
  }, [state?.palette, state?.scheme, state?.customColor]);
  const size = randomCanvas(state);
  const layout = state && state.kind !== "compatible" ? state.content.arrangement : undefined;
  return state ? (
    <div className="native-style-preview-window" style={{ overflow: "hidden" }}>
      {size ? <ObsCanvas size={size} reference={reference} region={editing && layout?.reserve === "custom" ? layout.region : undefined}>
        <StylePreviewContent state={state} transparent={!!reference} />
      </ObsCanvas> : <StylePreviewContent state={state} />}
    </div>
  ) : (
    <div role="status" className="native-style-preview-loading ui-empty-state">{uiText("nativeStylePreviewWindow.NativeStylePreviewWindow")}</div>
  );
}
