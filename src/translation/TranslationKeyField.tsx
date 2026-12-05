import { Eye, EyeOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Input } from "../components/shadcn/input";
import { Textarea } from "../components/shadcn/textarea";
import { Button } from "../components/shadcn/button";
import { uiText, type UiMessageKey } from "../i18n/index.ts";
const tr = (key: string) => uiText(`translation.${key}` as UiMessageKey);
export function TranslationKeyField({
  provider,
  serviceAccount = false,
  onSaved,
}: {
  provider: string;
  serviceAccount?: boolean;
  onSaved: () => void;
}) {
  const [saved, setSaved] = useState<boolean>();
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    void invoke<boolean>("translation_key_status", { provider })
      .then((value) => {
        if (active.current) setSaved(value === true);
      })
      .catch(() => {
        if (active.current) setError("keyStatusFailed");
      });
    return () => {
      active.current = false;
    };
  }, [provider]);
  const write = async (value: string) => {
    setBusy(true);
    setError("");
    try {
      await invoke("translation_save_key", { provider, key: value });
      if (!active.current) return;
      setSaved(!!value.trim());
      setEditing(false);
      setKey("");
      setShowKey(false);
      setRevealedKey(null);
      onSaved();
    } catch {
      if (active.current) setError("keySaveFailed");
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const toggleVisibility = async () => {
    if (showKey) {
      setShowKey(false);
      setRevealedKey(null);
      return;
    }
    if (editing || saved !== true) {
      setShowKey(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const value = await invoke<string>("translation_read_key", { provider });
      if (active.current) {
        setRevealedKey(value);
        setShowKey(true);
      }
    } catch {
      if (active.current) setError("keyReadFailed");
    } finally {
      if (active.current) setBusy(false);
    }
  };
  const label = tr(serviceAccount ? "serviceAccount" : "key");
  const showInput = editing || saved !== true;
  return (
    <div className="space-y-2">
      <label htmlFor="translation-key" className="block text-t2">
        {label}
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-1">
          {serviceAccount && showInput ? (
            <Textarea
              id="translation-key"
              aria-label={label}
              value={key}
              disabled={busy}
              onChange={(e) => setKey(e.target.value)}
            />
          ) : (
            <Input
              id="translation-key"
              aria-label={label}
              type={showKey ? "text" : "password"}
              className="min-w-0 flex-1"
              autoComplete="new-password"
              value={
                showInput ? key : showKey ? (revealedKey ?? "") : "••••••••"
              }
              placeholder={saved ? tr("keySavedPlaceholder") : undefined}
              readOnly={!showInput}
              disabled={busy}
              onChange={(e) => setKey(e.target.value)}
            />
          )}
          {!serviceAccount && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={busy || (!showInput && saved !== true)}
              aria-label={tr(showKey ? "hideKey" : "showKey")}
              title={tr(showKey ? "hideKey" : "showKey")}
              aria-pressed={showKey}
              onClick={() => void toggleVisibility()}
            >
              {showKey ? (
                <EyeOff size={16} aria-hidden="true" />
              ) : (
                <Eye size={16} aria-hidden="true" />
              )}
            </Button>
          )}
        </div>
        {showInput ? (
          <>
            <Button
              type="button"
              disabled={busy || !key.trim()}
              onClick={() => void write(key)}
            >
              {tr(busy ? "keySaving" : "saveKey")}
            </Button>
            {editing && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setKey("");
                  setShowKey(false);
                  setRevealedKey(null);
                  setError("");
                }}
              >
                {tr("cancelKeyChange")}
              </Button>
            )}
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setEditing(true);
              setShowKey(false);
              setRevealedKey(null);
              setError("");
            }}
          >
            {tr("replaceKey")}
          </Button>
        )}
        {saved === true && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void write("")}
          >
            {tr("clearKey")}
          </Button>
        )}
      </div>
      {(error || saved !== true || editing) && (
        <p
          role="status"
          className={`text-sm ${error ? "text-danger" : "text-t3"}`}
        >
          {error
            ? tr(error)
            : tr(
                saved === undefined
                  ? "keyChecking"
                  : saved
                    ? "keySavedPlaceholder"
                    : "keyNotSaved",
              )}
        </p>
      )}
    </div>
  );
}
