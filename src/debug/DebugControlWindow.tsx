import { DebugResourceRoom } from "./DebugResourceRoom";
import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Maximize2, X } from "lucide-react";
import { Button } from "../components/shadcn/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "../components/shadcn/dialog";
import { uiText, type UiMessageKey } from "../i18n";
import { useUiLanguage } from "../i18n/react";
import { DebugPanel } from "./DebugPanel";
import { emptyDebugRuntimeState } from "./debugControlProtocol";
import {
  sendDebugControlCommand,
  subscribeDebugControlState,
} from "./debugControlBridge";
import { DebugOutputLinks } from "./DebugOutputLinks";
import "./debugControlWindow.css";
import { useSession } from "../stores/session";
const text = (key: string) => uiText(key as UiMessageKey);
export function DebugControlWindow() {
  useUiLanguage();
  const [state, setState] = useState(emptyDebugRuntimeState),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [closing, setClosing] = useState(false);
  const win = getCurrentWindow();
  useEffect(() => {
    if (ready && !state.connected) {
      setClosing(false);
      void win.hide();
    }
  }, [ready, state.connected]);
  useEffect(() => {
    void useSession.getState().restore();
  }, []);
  useEffect(() => {
    let disposed = false,
      stop: (() => void) | undefined;
    void subscribeDebugControlState((value) => {
      if (!disposed) {
        setState(value);
        setReady(true);
      }
    })
      .then((unlisten) => {
        if (disposed) unlisten();
        else stop = unlisten;
      })
      .catch((e) => {
        if (!disposed) setError(String(e));
      });
    return () => {
      disposed = true;
      stop?.();
    };
  }, []);
  useEffect(() => {
    let disposed = false,
      stop: (() => void) | undefined;
    void win
      .onCloseRequested((event) => {
        event.preventDefault();
        if (state.running || state.status === "paused") setClosing(true);
        else void win.hide();
      })
      .then((unlisten) => {
        if (disposed) unlisten();
        else stop = unlisten;
      });
    return () => {
      disposed = true;
      stop?.();
    };
  }, [state.running, state.status]);
  const close = () => {
    if (state.running || state.status === "paused") setClosing(true);
    else void win.hide();
  };
  return (
    <div className="debug-control-window">
      <header className="debug-control-titlebar">
        <div className="debug-control-drag" data-tauri-drag-region>
          <strong data-tauri-drag-region>{text("debugPanel.title")}</strong>
          <span data-tauri-drag-region>{text("debugPanel.mode")}</span>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={uiText("titleBar.aria_label2")}
          onClick={() => void win.minimize()}
        >
          <Minus />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={uiText("titleBar.aria_label4")}
          onClick={() => void win.toggleMaximize()}
        >
          <Maximize2 />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={uiText("common.close")}
          onClick={close}
        >
          <X />
        </Button>
      </header>
      {ready && <DebugResourceRoom state={state} />}
      {ready ? (
        <DebugPanel
          state={state}
          onCommand={sendDebugControlCommand}
          outputLinks={<DebugOutputLinks />}
        />
      ) : (
        <div className="ui-empty-state" role="status">
          {error || text("debugPanel.waitMain")}
          {error && (
            <Button onClick={() => window.location.reload()}>
              {uiText("common.retry")}
            </Button>
          )}
        </div>
      )}
      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent className="debug-overlay">
          <DialogHeader>
            <DialogTitle>{text("debugPanel.closeTitle")}</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setClosing(false);
                void win.hide();
              }}
            >
              {text("debugPanel.hideContinue")}
            </Button>
            <Button
              onClick={() =>
                void sendDebugControlCommand({ type: "end" })
                  .then(() => {
                    setClosing(false);
                    return win.hide();
                  })
                  .catch((e) => setError(String(e)))
              }
            >
              {text("debugPanel.endClose")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
