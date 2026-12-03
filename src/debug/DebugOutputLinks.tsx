import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  nativeObsConfigurationStore,
  type NativeObsConfiguration,
} from "../obs/nativeObsConfigurations";
import { obsServiceStatus, obsOutputUrl } from "../obs/obsService";
import { UiSelect } from "../components/ui/Select";
import { Input } from "../components/shadcn/input";
import { Button } from "../components/shadcn/button";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "../components/shadcn/popover";
import { uiText, type UiMessageKey } from "../i18n";
import { useUiLanguage } from "../i18n/react";
import "./DebugOutputLinks.css";
export function DebugOutputLinks() {
  useUiLanguage();
  const [outputs, setOutputs] = useState<NativeObsConfiguration[]>([]),
    [selected, setSelected] = useState(""),
    [port, setPort] = useState(0),
    [copied, setCopied] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true,
      stop: (() => void) | undefined;
    const refresh = () =>
      Promise.all([
        nativeObsConfigurationStore.load(),
        obsServiceStatus(),
      ]).then(
        ([configs, status]) => {
          if (active) {
            setOutputs(configs);
            setSelected((current) =>
              configs.some((c) => c.id === current)
                ? current
                : configs[0]?.id || "",
            );
            setPort(status.running ? status.port : 0);
            setError(status.error || "");
          }
        },
        (e) => {
          if (active) setError(String(e));
        },
      );
    void refresh();
    void listen("obs:configurations-changed", () => void refresh()).then(
      (unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      },
    );
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  const output = outputs.find((c) => c.id === selected),
    url = output && port ? `${obsOutputUrl(port, output)}&room=0000` : "";
  const text = (key: string) => uiText(key as UiMessageKey);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" className="debug-output-trigger">
          {text("debugPanel.outputTitle")}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="right"
        align="end"
        className="debug-output-popover"
        aria-label={text("debugPanel.outputTitle")}
      >
        <h3>{text("debugPanel.outputTitle")}</h3>

        {outputs.length ? (
          <>
            <UiSelect
              ariaLabel={text("debugPanel.outputTitle")}
              value={selected}
              options={outputs.map((c) => ({ value: c.id, label: c.name }))}
              onValueChange={(value) => {
                setSelected(value);
                setCopied(false);
              }}
            />
            <div className="flex gap-2">
              <Input
                aria-label={text("debugPanel.outputTitle")}
                value={url}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button
                disabled={!url}
                onClick={() =>
                  void navigator.clipboard.writeText(url).then(
                    () => setCopied(true),
                    () => setError(uiText("debug.copyFailed")),
                  )
                }
              >
                {text(copied ? "debugPanel.copied" : "debugPanel.copy")}
              </Button>
            </div>
          </>
        ) : (
          <p>{text("debugPanel.noOutput")}</p>
        )}
        {error && <p role="alert">{error}</p>}
      </PopoverContent>
    </Popover>
  );
}
