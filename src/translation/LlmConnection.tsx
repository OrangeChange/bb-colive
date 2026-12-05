import { useEffect, useRef, useState } from "react";
import { Button } from "../components/shadcn/button";
import { Input } from "../components/shadcn/input";
import { UiSelect } from "../components/ui/Select";
import { UiCombobox } from "../components/ui/Combobox";
import { uiText, type UiMessageKey } from "../i18n/index.ts";
import type { TranslationSettings } from "./model.ts";
import { setTranslationSettings } from "./store.ts";
import { translationTransport } from "./runtime.ts";
import { TranslationKeyField } from "./TranslationKeyField";
import {
  isLlm,
  LLM_SERVICES,
  llmService,
  cachedLlmModels,
  clearLlmModels,
  loadLlmModels,
  type LlmModel,
} from "./llmModels.ts";
const tr = (key: string) => uiText(`translation.${key}` as UiMessageKey);
export function LlmConnection({ settings }: { settings: TranslationSettings }) {
  const service = llmService(settings);
  const [models, setModels] = useState<LlmModel[] | undefined>(() =>
    cachedLlmModels(settings),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const context = JSON.stringify([
    settings.provider,
    service.endpoint,
    settings.options?.apiSource,
  ]);
  useEffect(() => {
    request.current++;
    setLoading(false);
    setError("");
    setModels(cachedLlmModels(settings));
    if (service.official && !settings.model.trim() && isLlm(settings.provider))
      setTranslationSettings({ model: LLM_SERVICES[settings.provider].model });
    return () => {
      request.current++;
    };
  }, [context]);
  const refresh = async () => {
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const rows = await loadLlmModels(settings, translationTransport, true);
      if (request.current === id) setModels(rows);
    } catch (e) {
      if (request.current === id) {
        const code = e instanceof Error ? e.message : String(e);
        setError(
          code === "credentials"
            ? "modelsCredentials"
            : code === "quota"
              ? "modelsQuota"
              : "modelsUnavailable",
        );
      }
    } finally {
      if (request.current === id) setLoading(false);
    }
  };
  const source = (value: string) => {
    const official = value === "official";
    setTranslationSettings({
      endpoint:
        official && isLlm(settings.provider)
          ? LLM_SERVICES[settings.provider].endpoint
          : service.official
            ? ""
            : settings.endpoint,
      options: {
        ...settings.options,
        apiSource: official ? "official" : "custom",
      },
    });
  };
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="translation-api-source" className="block text-t2">
          {tr("endpoint")}
        </label>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <UiSelect
            id="translation-api-source"
            ariaLabel={tr("endpointSource")}
            value={service.official ? "official" : "custom"}
            options={[
              { value: "official", label: tr("officialEndpoint") },
              { value: "custom", label: tr("customEndpoint") },
            ]}
            onValueChange={source}
          />
          {service.official ? (
            <span className="min-w-0 break-all text-sm text-t3">
              {service.endpoint}
            </span>
          ) : (
            <Input
              className="min-w-0 flex-1 basis-64"
              aria-label={tr("endpoint")}
              autoCapitalize="none"
              spellCheck={false}
              value={settings.endpoint}
              placeholder="https://api.example.com/v1"
              onChange={(e) =>
                setTranslationSettings({ endpoint: e.target.value })
              }
            />
          )}
        </div>
      </div>
      <div className="space-y-2">
        <label htmlFor="translation-model" className="block text-t2">
          {tr("model")}
        </label>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <UiCombobox
            id="translation-model"
            showAllOnOpen
            ariaLabel={tr("model")}
            placeholder={tr("modelPlaceholder")}
            className="min-w-0 flex-1 basis-64"
            value={settings.model}
            options={(models ?? []).map((model) => ({
              value: model.id,
              label:
                model.name === model.id
                  ? model.id
                  : `${model.name} · ${model.id}`,
              group: "suggestion",
            }))}
            groupLabels={{ suggestion: tr("availableModels") }}
            onValueChange={(model) => setTranslationSettings({ model })}
          />
          <Button
            type="button"
            variant="outline"
            disabled={loading || !service.endpoint}
            onClick={() => void refresh()}
          >
            {tr(
              loading
                ? "modelsLoading"
                : models
                  ? "refreshModels"
                  : "getModels",
            )}
          </Button>
        </div>
        {(error || models?.length === 0) && (
          <p role="status" className="text-sm text-t2">
            {tr(error || "modelsEmpty")}
          </p>
        )}
      </div>
      <TranslationKeyField
        key={settings.provider}
        provider={settings.provider}
        onSaved={() => {
          setTranslationSettings({});
          request.current++;
          clearLlmModels(settings);
          setModels(undefined);
          setLoading(false);
          setError("");
        }}
      />
    </div>
  );
}
