import { useEffect, useState } from "react";
import { Button } from "../components/shadcn/button";
import { uiText, type UiMessageKey } from "../i18n";
import { useUiLanguage } from "../i18n/react";
import { openDebugControlWindow } from "./debugControlBridge";
import { useConnection } from "../stores/connection";
export function DebugControls() {
  useUiLanguage();
  const connected = useConnection((s) => s.state.status === "connected");
  const [error, setError] = useState("");
  const open = () => {
    setError("");
    void openDebugControlWindow().catch(() =>
      setError(uiText("debugPanel.windowFailed" as UiMessageKey)),
    );
  };
  useEffect(() => {
    if (connected) open();
  }, [connected]);
  return (
    <div className="flex items-center gap-2" data-debug-controls>
      <span className="ui-type-control text-t2">{uiText("debug.title")}</span>
      <Button
        variant="outline"
        disabled={!connected}
        title={uiText("debugPanel.openHint" as UiMessageKey)}
        onClick={open}
      >
        {uiText("debugPanel.open" as UiMessageKey)}
      </Button>
      {error && (
        <span className="text-danger text-xs" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
