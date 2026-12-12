import { useTranslation } from "../translation/store.ts";
import { setUiLanguage, getUiLanguage, uiText } from "../i18n/index.ts";
import { resolveOutputScheme } from "./obsConfigurationIdentity.ts";
import { subscribeLaplaceObsScene, parseLaplaceObsScene } from "./laplaceObsScene.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { StylePreviewPage } from "../preview/StylePreviewPage.tsx";
import { applyThemeToDocument } from "../theme.ts";
import { ObsStateView } from "./ObsStateView.tsx";
import { installObsCustomCssBridge } from "./obsCustomCssBridge.ts";
import { GiftEffectOverlay } from "../components/GiftEffectOverlay.tsx";
import type { GiftEffectNotice } from "../windows/giftEffectBus.ts";
import {
  createObsGiftEffectGate,
  obsGiftEffectResource,
  createObsMessageGate,
} from "./obsBrowserState.ts";
import { obsSampleDisplay } from "./obsSamples.ts";
import { rebaseThemeResourceOrigin } from "../themes/themeResourceOrigin.ts";
import { applyObsDelta, type ObsMessage, type ObsWireState } from "./obsProtocol.ts";
import "../compat/blivechat/register.tsx";
import "../compat/openlive/register.tsx";
import "../compat/laplace/register.tsx";
import "../shadcn.css";
import "../components/themeWorkspace.css";
import "../components/nativeThemeEditor.css";
import "./obs.css";
document.documentElement.dataset.obsBrowser = "true";
const stopCustomCssBridge = installObsCustomCssBridge(document);
if (import.meta.hot) import.meta.hot.dispose(stopCustomCssBridge);
function BrowserOutput() {
  const [scene, setScene] = useState<ReturnType<typeof parseLaplaceObsScene>>();
  useEffect(() => subscribeLaplaceObsScene(window, setScene), []);
  const [notices, setNotices] = useState<GiftEffectNotice[]>([]);
  const socketRef = useRef<WebSocket | undefined>(undefined),
    [state, setState] = useState<ObsWireState>();
  useLayoutEffect(() => {
    if (state) applyThemeToDocument(state.palette ?? "sakura", state.scheme, state.customColor);
  }, [state?.palette, state?.scheme, state?.customColor]);
  useEffect(() => {
    let socket: WebSocket,
      retry: ReturnType<typeof setTimeout>,
      disposed = false;
    const gate = createObsMessageGate();
    const effectGate = createObsGiftEffectGate();
    let roomId: string | number | null | undefined;
    const connect = () => {
      gate.reset();
      effectGate.reset();
      setNotices([]);
      socket = socketRef.current = new WebSocket(
        `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws${location.search}`,
      );
      let previous: ObsWireState | undefined;
      socket.onmessage = (event) => {
        let message = JSON.parse(event.data) as ObsMessage & { uiLanguage?: string; type: string };
        if (message.uiLanguage) {
          setUiLanguage(message.uiLanguage);
          const language = getUiLanguage();
          if (document.documentElement.lang !== language) document.documentElement.lang = language;
          const title = uiText("obs.pageTitle");
          if (document.title !== title) document.title = title;
        }
        if (message.type === "delta") {
          if (previous && previous.identity === message.identity && previous.sequence >= message.sequence) return;
          const next = applyObsDelta(previous, message);
          if (!next) { socket.close(); return; }
          message = next;
        } else if (message.type === "state") {
          message = { ...message, snapshot: rebaseThemeResourceOrigin(message.snapshot, location.origin) };
          socket.send(JSON.stringify({ type: "delta" }));
        }
        if (
          message.type === "state" &&
          gate.accept(message.identity, message.sequence)
        ) {
          if (roomId !== message.snapshot.roomId || message.arrangement?.mode === "random") {
            roomId = message.snapshot.roomId;
            setNotices([]);
          }
          if (message.giftEffectSession)
            effectGate.baseline(
              message.giftEffectSession,
              message.giftEffectSequence ?? 0,
            );
          if (message.translation && previous?.translation !== message.translation) useTranslation.setState(message.translation);
          previous = message;
          setState(message);
        } else if (
          message.type === "gift-effect" &&
          effectGate.accept(message.session, message.sequence)
        ) {
          const notice = {
            event: message.notice.event,
            resource: obsGiftEffectResource(
              message.notice.resource,
              location.origin,
            ),
          };
          setNotices((previous) => [...previous.slice(-32), notice]);
        } else if (message.type === "status") {
          setState(undefined);
          setNotices([]);
        }
      };
      socket.onclose = () => {
        if (disposed) return;
        setState(undefined);
        setNotices([]);
        if (!disposed) retry = setTimeout(connect, 1500);
      };
    };
    connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, []);
  const displayed =
    state && new URLSearchParams(location.search).get("preview") === "sample"
      ? obsSampleDisplay(state, true)
      : state;
  return (
    <div className="obs-output-root">
      {displayed && displayed.arrangement?.mode !== "random" && (
        <GiftEffectOverlay
          key={displayed.snapshot.roomId}
          enabled={displayed?.preferences.showGiftEffect ?? false}
          guardEnabled={displayed?.preferences.showGuardEffect ?? false}
          notices={notices}
          roomKey={displayed.snapshot.roomId ?? null}
        />
      )}
      {displayed && (
        <ObsStateView
          key={displayed.identity}
          scheme={resolveOutputScheme(displayed.scheme, displayed.outputScheme, undefined, displayed.snapshot.mode === "laplace" ? scene : undefined)}
          sceneName={displayed.snapshot.mode === "laplace" ? scene?.sceneName : undefined}
          state={displayed}
          onRenderStatus={(message) =>
            socketRef.current?.send(JSON.stringify(message))
          }
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  location.pathname === "/preview" ? <StylePreviewPage /> : <BrowserOutput />,
);
