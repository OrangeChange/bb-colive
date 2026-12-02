import {DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuSeparator} from "../components/shadcn/dropdown-menu";
import { UiSelect } from "../components/ui/Select";
import {
  advancedOptionSupport,
  loadDeepLLanguages,
  type DeepLLanguage,
} from "./advancedOptions.ts";
import { translationRunState } from "./status.ts";
import { translationServiceResources } from "./serviceResources.ts";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  availableTranslationLanguages,
  loadLibreLanguages,
  isTranslationLanguageError,
  languageNames,
  type LibreLanguage,
} from "./languageSupport.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Languages, X, ChevronDown, ExternalLink } from "lucide-react";
import { useUiLanguage } from "../i18n/react.ts";
import { uiText, type UiMessageKey } from "../i18n/index.ts";
import { Button } from "../components/shadcn/button";
import { Input } from "../components/shadcn/input";
import { Textarea } from "../components/shadcn/textarea";
import { SwitchButton } from "../components/SettingsSwitch";
import { SettingsListSelect } from "../components/SettingsListSelect";
import {
  CORE_TRANSLATION_LANGUAGES,
  TRANSLATION_EVENT_GROUPS,
  translationDisplay,
  translationConfigKey,
  type TranslationOutput,
  type TranslationProvider,
  type TranslationMode,
  type TranslationOptions,
} from "./model.ts";
import { setTranslationSettings, useTranslation } from "./store.ts";
import { translateText } from "./providers.ts";
import { translationTransport } from "./runtime.ts";

const coreLanguages = new Set<string>(CORE_TRANSLATION_LANGUAGES);
export const tr = (key: string, parameters?: Record<string, unknown>) =>
  uiText(`translation.${key}` as UiMessageKey, parameters);
export function translationError(error: unknown) {
  const code = error instanceof Error ? error.message : String(error);
  if (code === "templateUnavailable") return uiText("voiceTemplate.unavailable");
  if (code === "templateFields" || code === "tokens") return uiText("voiceTemplate.fieldsError");
  if (code.startsWith("languagePair|")) {
    const [, provider, source, target] = code.split("|");
    const engines: Record<string, string> = {
      caiyun: tr("caiyun"),
      baidu: tr("baidu"),
      youdao: tr("youdao"),
      http: tr("http"),
      openai: tr("openaiCompatible"),
      libretranslate: "LibreTranslate",
      mymemory: "MyMemory",
      deepl: "DeepL",
      google: "Google Cloud Translation",
      microsoft: "Azure Translator",
      gemini: "Gemini",
      claude: "Claude",
    };
    return tr(source === "auto" ? "unsupportedDetected" : "unsupportedPair", {
      engine: engines[provider] ?? provider,
      source: languageNames[source] ?? source,
      target: languageNames[target] ?? target,
    });
  }
  return tr(
    [
      "configure",
      "network",
      "timeout",
      "quota",
      "credentials",
      "service",
      "empty",
      "tokens",
      "tooLong",
      "queueFull",
      "storage",
      "terminology",
      "sourceUnknown",
      "languagesUnavailable",
      "linkUnavailable",
    ].includes(code)
      ? code
      : "service",
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <span className="text-t2">{label}</span>
      <div className="min-w-0 max-w-full">{children}</div>
    </div>
  );
}
export function TranslationPanel() {
  useUiLanguage();
  const { settings, pending, error, limitedUntil } = useTranslation();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!limitedUntil || limitedUntil <= Date.now()) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= limitedUntil) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [limitedUntil]);
  const [key, setKey] = useState("");
  const [notice, setNotice] = useState("");
  const [testError, setTestError] = useState("");
  const [text, setText] = useState("Hello! Thank you for the stream.");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const testRequest = useRef(0);
  const testConfiguration = JSON.stringify([translationConfigKey(settings), settings.target, text]);
  useEffect(() => {
    testRequest.current++;
    setResult("");
    setTestError("");
    setBusy(false);
    return () => { testRequest.current++; };
  }, [testConfiguration]);
  const [languageRefresh, setLanguageRefresh] = useState(0);
  const [deepLInfo, setDeepLInfo] = useState<{
    endpoint: string;
    languages?: DeepLLanguage[];
    loading: boolean;
    error?: unknown;
  }>({ endpoint: "", loading: false });
  useEffect(() => {
    if (settings.provider !== "deepl") return;
    let cancelled = false;
    setDeepLInfo({ endpoint: settings.endpoint, loading: true });
    void loadDeepLLanguages(settings, translationTransport, languageRefresh > 0)
      .then((languages) => {
        if (!cancelled)
          setDeepLInfo({
            endpoint: settings.endpoint,
            languages,
            loading: false,
          });
      })
      .catch((error) => {
        if (!cancelled)
          setDeepLInfo({ endpoint: settings.endpoint, loading: false, error });
      });
    return () => {
      cancelled = true;
    };
  }, [settings.provider, settings.endpoint, languageRefresh]);
  const advancedSupport = advancedOptionSupport(
    settings,
    deepLInfo.endpoint === settings.endpoint ? deepLInfo.languages : undefined,
  );
  const availableControl = (
    available: boolean | undefined,
    children: ReactNode,
  ) => (
    <fieldset
      disabled={available !== true}
      className="min-w-0 space-y-4 disabled:opacity-60"
    >
      {children}
    </fieldset>
  );
  const [libreInfo, setLibreInfo] = useState<{
    endpoint: string;
    languages?: LibreLanguage[];
    error?: unknown;
    loading: boolean;
  }>({ endpoint: "", loading: false });
  useEffect(() => {
    if (settings.provider !== "libretranslate") return;
    let cancelled = false;
    setLibreInfo((previous) => ({
      endpoint: settings.endpoint,
      languages:
        previous.endpoint === settings.endpoint
          ? previous.languages
          : undefined,
      loading: true,
    }));
    const timer = setTimeout(() => {
      void loadLibreLanguages(
        settings,
        translationTransport,
        languageRefresh > 0,
      )
        .then((languages) => {
          if (!cancelled)
            setLibreInfo({
              endpoint: settings.endpoint,
              languages,
              loading: false,
            });
        })
        .catch((error) => {
          if (!cancelled)
            setLibreInfo({
              endpoint: settings.endpoint,
              error,
              loading: false,
            });
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [settings.provider, settings.endpoint, languageRefresh]);
  const libre =
    libreInfo.endpoint === settings.endpoint ? libreInfo.languages : undefined;
  const sourceLanguages = availableTranslationLanguages(
    settings,
    "source",
    libre,
  );
  const targetLanguages = availableTranslationLanguages(
    settings,
    "target",
    libre,
  );
  const languageOptions = (values: string[], sources = false) => values.map(value => ({value,label:languageNames[value],group:sources ? tr(coreLanguages.has(value) ? 'commonLanguages' : 'otherSources') : undefined}));
  const selectedGroups = TRANSLATION_EVENT_GROUPS.filter(group=>settings.autoEvents?.[group] !== false);
  const validPair =
    (settings.source === "auto" || sourceLanguages.includes(settings.source)) &&
    targetLanguages.includes(settings.target);
  const languageNotice =
    settings.provider === "libretranslate" && (!libre || libreInfo.loading)
      ? libreInfo.error
        ? translationError(libreInfo.error)
        : tr("languagesLoading")
      : !validPair
        ? tr("reselectLanguage")
        : "";
  const refreshLanguages = () => {
    if (["libretranslate", "deepl"].includes(settings.provider))
      setLanguageRefresh((value) => value + 1);
  };
  const modes = ["original", "bilingual", "translated"].map((value) => ({
    value,
    label: tr(value),
  }));
  const section = "space-y-4 rounded-xl border border-line bg-surface p-4";
  const runState = validPair
    ? translationRunState(settings, pending, error, limitedUntil, now)
    : "setup";
  const llm = ["gemini", "openai", "claude"].includes(settings.provider);
  const o = settings.options ?? {};
  const apiResources = translationServiceResources(settings);
  const openApiResource = async (url: string) => {
    try {
      await openUrl(url);
    } catch {
      setNotice("linkUnavailable");
    }
  };
  const option = (patch: Partial<TranslationOptions>) =>
    setTranslationSettings({ options: { ...o, ...patch } });
  const field = (name: keyof TranslationOptions, placeholder = "") => (
    <label className="block space-y-2">
      <span>{tr(name)}</span>
      <Input
        aria-label={tr(name)}
        value={String(o[name] ?? "")}
        placeholder={placeholder}
        onChange={(event) => option({ [name]: event.target.value })}
      />
    </label>
  );
  const select = (
    name: keyof TranslationOptions,
    values: string[],
    fallback: string,
  ) => (
    <Field label={tr(name)}>
      <SettingsListSelect
        ariaLabel={tr(name)}
        value={String(o[name] ?? fallback)}
        options={values.map((value) => ({ value, label: tr(value) }))}
        onChange={(value) => option({ [name]: value })}
      />
    </Field>
  );
  const toggle = (
    name: "useGlossary" | "fallback" | "ignoreCase",
    fallback = false,
  ) => (
    <Field label={tr(name)}>
      <SwitchButton
        label={tr(name)}
        checked={o[name] ?? fallback}
        onChange={() => option({ [name]: !(o[name] ?? fallback) })}
      />
    </Field>
  );
  const providers = [
    ["mymemory", "MyMemory"],
    ["libretranslate", "LibreTranslate"],
    ["deepl", "DeepL"],
    ["google", "Google Cloud Translation"],
    ["microsoft", "Azure Translator"],
    ["baidu", tr("baidu")],
    ["youdao", tr("youdao")],
    ["caiyun", tr("caiyun")],
    ["openai", tr("openaiCompatible")],
    ["gemini", "Gemini"],
    ["claude", "Claude"],
    ["http", tr("http")],
  ].map(([value, label]) => ({
    value,
    label,
    group: tr(
      ["openai", "gemini", "claude"].includes(value)
        ? "models"
        : value === "http"
          ? "custom"
          : "services",
    ),
  }));
  async function test() {
    const request = ++testRequest.current;
    setBusy(true);
    setResult("");
    setTestError("");
    try {
      const translated = await translateText(
        text,
        settings.target,
        settings,
        translationTransport,
      );
      if (request === testRequest.current) setResult(translated);
    } catch (error) {
      if (request === testRequest.current) setTestError(error instanceof Error ? error.message : String(error));
    } finally {
      if (request === testRequest.current) setBusy(false);
    }
  }
  return (
    <section className="min-h-0 flex-1 overflow-y-auto p-4 text-t1">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="space-y-2">
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            <Languages className="size-5" />
            {tr("title")}
          </h1>
          {pending > 0 && (
            <p role="status" className="text-sm text-t2">
              {tr("pending", { count: pending })}
            </p>
          )}
          {runState === "limited" && (
            <p role="status" className="text-sm text-t2">
              {tr("stateHint_limited", {
                seconds: Math.max(0, Math.ceil((limitedUntil - now) / 1000)),
              })}
            </p>
          )}
          {error && !(runState === "limited" && error === "quota") && (
            <p role="alert" className="break-words text-sm text-danger">
              {translationError(error)}
            </p>
          )}
        </header>
        <section className={section} aria-labelledby="translation-rules-title">
          <h2 id="translation-rules-title" className="font-semibold">
            {tr("translationSettings")}
          </h2>
          <Field label={tr("auto")}>
            <SwitchButton
              label={tr("auto")}
              checked={settings.enabled}
              onChange={() =>
                setTranslationSettings({ enabled: !settings.enabled })
              }
            />
          </Field>
          <Field label={tr("source")}>
            <div className="settings-list-select-wrap">
              <UiSelect
                ariaLabel={tr("source")}
                className="w-full"
                value={settings.source}
                placeholder={tr("selectLanguage")}
                options={[
                  { value: "auto", label: tr("detect") },
                  ...languageOptions(sourceLanguages,true),
                ]}
                onValueChange={(source) => setTranslationSettings({ source })}
                onOpenChange={(open) => {
                  if (open) refreshLanguages();
                }}
              />
            </div>
          </Field>
          <Field label={tr("target")}>
            <div className="settings-list-select-wrap">
              <UiSelect
                ariaLabel={tr("target")}
                className="w-full"
                value={settings.target}
                placeholder={tr("selectLanguage")}
                options={languageOptions(targetLanguages)}
                onValueChange={(target) => setTranslationSettings({ target })}
                onOpenChange={(open) => {
                  if (open) refreshLanguages();
                }}
              />
            </div>
          </Field>
          {languageNotice && (
            <p role="status" className="text-sm text-t3">
              {languageNotice}
            </p>
          )}
          <Field label={tr('autoScope')}>
            <div className="settings-list-select-wrap"><DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" aria-label={tr('autoScope')} className="w-full justify-between font-normal">
                {selectedGroups.length===6 ? tr('allEvents') : selectedGroups.length ? tr('selectedGroups',{count:selectedGroups.length}) : tr('noEvents')}<ChevronDown className="size-4" />
              </Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuCheckboxItem checked={selectedGroups.length===6} onSelect={event=>event.preventDefault()} onCheckedChange={checked=>setTranslationSettings({autoEvents:Object.fromEntries(TRANSLATION_EVENT_GROUPS.map(group=>[group,checked===true]))})}>{tr('allEvents')}</DropdownMenuCheckboxItem>
                <DropdownMenuSeparator />
                {TRANSLATION_EVENT_GROUPS.map(group=><DropdownMenuCheckboxItem key={group} checked={settings.autoEvents?.[group]!==false} onSelect={event=>event.preventDefault()} onCheckedChange={checked=>setTranslationSettings({autoEvents:{...settings.autoEvents,[group]:checked===true}})}>{tr(`scope_${group}`)}</DropdownMenuCheckboxItem>)}
              </DropdownMenuContent>
            </DropdownMenu></div>
          </Field>
        </section>
        <section className={section} aria-labelledby="translation-output-title">
          <h2 id="translation-output-title" className="font-semibold">
            {tr("displayAndSpeech")}
          </h2>
          {(["main", "display", "obs", "review"] as TranslationOutput[]).map(
            (output) => {
              const display = translationDisplay(settings, output);
              return (
                <Field
                  key={output}
                  label={tr(output === "display" ? "windows" : output)}
                >
                  <SettingsListSelect
                    ariaLabel={`${tr(output)} ${tr("displays")}`}
                    options={modes}
                    value={display.mode}
                    onChange={(mode) =>
                      setTranslationSettings({
                        outputs: {
                          ...settings.outputs,
                          [output]: {
                            language: settings.target,
                            mode: mode as TranslationMode,
                          },
                        },
                      })
                    }
                  />
                </Field>
              );
            },
          )}
          <Field label={tr("speech")}>
            <SettingsListSelect
              ariaLabel={tr("speech")}
              value={settings.speech}
              options={[{value:"original",label:tr("useOriginal")},{value:"translated",label:tr("useTranslation")}]}
              onChange={(speech) =>
                setTranslationSettings({
                  speech: speech as "original" | "translated",
                })
              }
            />
          </Field>
          <p className="text-sm text-t3">{tr("speechHint")}</p>
        </section>
        <section
          className={section}
          aria-labelledby="translation-service-title"
        >
          <h2 id="translation-service-title" className="font-semibold">
            {tr("serviceSettings")}
          </h2>
          <Field label={tr("engine")}>
            <SettingsListSelect
              ariaLabel={tr("engine")}
              value={settings.provider}
              options={providers}
              onChange={(provider) => {
                const next =
                  settings.services?.[provider as TranslationProvider];
                setTranslationSettings({
                  provider: provider as TranslationProvider,
                  endpoint: next?.endpoint ?? "",
                  model: next?.model ?? "",
                  options: next?.options ?? {},
                  services: {
                    ...settings.services,
                    [settings.provider]: {
                      endpoint: settings.endpoint,
                      model: settings.model,
                      options: settings.options,
                    },
                  },
                });
                setKey("");
                setNotice("");
                setTestError("");
                setResult("");
              }}
            />
          </Field>
          {apiResources && <div role="group" className="flex flex-wrap gap-2" aria-label={tr("apiResources")}>
            {([["console", "apiConsole"], ["docs", "apiDocs"], ["pricing", "apiPricing"]] as const).map(([resource, label]) => apiResources[resource] &&
              <Button key={resource} variant="outline" type="button" onClick={() => void openApiResource(apiResources[resource]!)}><ExternalLink className="size-3.5" />{tr(label)}</Button>,
            )}
          </div>}
          {settings.provider === "mymemory" ? (
            <p className="text-sm text-t3">{tr("freeHint")}</p>
          ) : (
            <>
              {settings.provider === "google" &&
                select("edition", ["basic", "advanced"], "basic")}
              {settings.provider === "google" && o.edition === "advanced" && (
                <>
                  {field("project")}
                  {field("region", "us-central1")}
                </>
              )}
              {["baidu", "youdao"].includes(settings.provider) &&
                field("appId")}
              {settings.provider === "microsoft" && field("region")}
              {["openai", "libretranslate", "http"].includes(
                settings.provider,
              ) && (
                <label className="block space-y-2">
                  <span>{tr("endpoint")}</span>
                  <Input
                    aria-label={tr("endpoint")}
                    value={settings.endpoint}
                    placeholder={
                      settings.provider === "libretranslate"
                        ? "http://localhost:5000"
                        : "https://api.example.com/v1"
                    }
                    onChange={(event) =>
                      setTranslationSettings({ endpoint: event.target.value })
                    }
                  />
                </label>
              )}
              {settings.provider === "deepl" && (
                <Field label={tr("endpoint")}>
                  <SettingsListSelect
                    ariaLabel={tr("endpoint")}
                    value={settings.endpoint || "https://api.deepl.com"}
                    options={[
                      {
                        value: "https://api.deepl.com",
                        label: "api.deepl.com",
                      },
                      {
                        value: "https://api-free.deepl.com",
                        label: "api-free.deepl.com",
                      },
                    ]}
                    onChange={(endpoint) =>
                      setTranslationSettings({ endpoint })
                    }
                  />
                </Field>
              )}
              {llm && (
                <label className="block space-y-2">
                  <span>{tr("model")}</span>
                  <Input
                    aria-label={tr("model")}
                    value={settings.model}
                    onChange={(event) =>
                      setTranslationSettings({ model: event.target.value })
                    }
                  />
                </label>
              )}
              {settings.provider === "http" && (
                <div className="space-y-4">
                  <label className="block space-y-2">
                    <span>{tr("requestTemplate")}</span>
                    <Textarea
                      aria-label={tr("requestTemplate")}
                      value={o.requestTemplate ?? ""}
                      placeholder={'{"text":"{{text}}","to":"{{target}}"}'}
                      onChange={(event) =>
                        option({ requestTemplate: event.target.value })
                      }
                    />
                  </label>
                  {field("responsePath", "data.translation")}
                  <p className="text-sm text-t3">{tr("httpHint")}</p>
                </div>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <label className="w-full min-w-0 space-y-2">
                  <span>
                    {tr(
                      settings.provider === "google" && o.edition === "advanced"
                        ? "serviceAccount"
                        : "key",
                    )}
                  </span>
                  {settings.provider === "google" &&
                  o.edition === "advanced" ? (
                    <Textarea
                      aria-label={tr("serviceAccount")}
                      value={key}
                      onChange={(event) => setKey(event.target.value)}
                    />
                  ) : (
                    <Input
                      type="password"
                      autoComplete="off"
                      aria-label={tr("key")}
                      value={key}
                      onChange={(event) => setKey(event.target.value)}
                    />
                  )}
                </label>
                <Button
                  disabled={!key.trim()}
                  onClick={() => {
                    void invoke("translation_save_key", {
                      provider:
                        settings.provider === "google" &&
                        o.edition === "advanced"
                          ? "google-advanced"
                          : settings.provider,
                      key,
                    })
                      .then(() => {
                        setKey("");
                        setNotice("keySaved");
                        refreshLanguages();
                      })
                      .catch((error) =>
                        setNotice(
                          error instanceof Error
                            ? error.message
                            : String(error),
                        ),
                      );
                  }}
                >
                  {tr("saveKey")}
                </Button>
                <Button
                  onClick={() => {
                    void invoke("translation_save_key", {
                      provider:
                        settings.provider === "google" &&
                        o.edition === "advanced"
                          ? "google-advanced"
                          : settings.provider,
                      key: "",
                    })
                      .then(() => {
                        setKey("");
                        setNotice("keyCleared");
                      })
                      .catch((error) =>
                        setNotice(
                          error instanceof Error
                            ? error.message
                            : String(error),
                        ),
                      );
                  }}
                >
                  {tr("clearKey")}
                </Button>
              </div>
              {["openai", "libretranslate", "http"].includes(
                settings.provider,
              ) && <p className="text-sm text-t3">{tr("optionalKey")}</p>}
            </>
          )}
          {notice && (
            <p role="status" className="break-words text-sm text-t2">
              {["keySaved", "keyCleared"].includes(notice)
                ? tr(notice)
                : translationError(notice)}
            </p>
          )}
          {settings.provider !== "mymemory" && (
            <details className="space-y-4 border-t border-line pt-4">
              <summary className="cursor-pointer font-semibold">
                {tr("advancedSettings")}
              </summary>
              <p className="text-sm text-t3">{tr("advancedApplicability")}</p>
              {settings.provider === "deepl" && (
                <div className="space-y-2">
                  {Boolean(deepLInfo.loading || deepLInfo.error) && (
                    <p className="text-sm text-t3">
                      {tr(
                        deepLInfo.loading
                          ? "languagesLoading"
                          : "capabilitiesUnavailable",
                      )}
                    </p>
                  )}
                  <Button
                    variant="outline"
                    disabled={deepLInfo.loading}
                    onClick={refreshLanguages}
                  >
                    {tr("checkCapabilities")}
                  </Button>
                </div>
              )}
              {(llm ||
                settings.provider === "libretranslate" ||
                settings.provider === "microsoft") && (
                <>
                  {settings.provider === "microsoft" && (
                    <>
                      {availableControl(
                        advancedSupport.glossary,
                        toggle("useGlossary"),
                      )}
                      <p className="text-sm text-t3">{tr("microsoftTerms")}</p>
                    </>
                  )}
                  <fieldset
                    disabled={
                      settings.provider === "microsoft" &&
                      !advancedSupport.glossary
                    }
                    className="min-w-0 disabled:opacity-60"
                  >
                    <label className="block space-y-2">
                      <span>{tr("glossary")}</span>
                      <Textarea
                        aria-label={tr("glossary")}
                        value={settings.glossary}
                        placeholder="Orange = 橙子"
                        onChange={(event) =>
                          setTranslationSettings({
                            glossary: event.target.value,
                          })
                        }
                      />
                    </label>
                  </fieldset>
                  <p className="text-sm text-t3">
                    {tr(llm ? "llmHint" : "pairsHint")}
                  </p>
                </>
              )}
              {["deepl", "youdao"].includes(settings.provider) && (
                <>
                  {availableControl(
                    settings.provider === "deepl"
                      ? advancedSupport.glossary
                      : true,
                    field("glossaryId"),
                  )}
                  <p className="text-sm text-t3">
                    {tr(
                      settings.provider === "deepl"
                        ? "deeplTerms"
                        : "youdaoTerms",
                    )}
                  </p>
                </>
              )}
              {settings.provider === "google" && o.edition === "advanced" && (
                <>
                  {field("glossaryId")}
                  {availableControl(
                    advancedSupport.ignoreCase,
                    toggle("ignoreCase"),
                  )}
                  {select(
                    "quality",
                    ["defaultModel", "nmt", "translation-llm"],
                    "defaultModel",
                  )}
                </>
              )}
              {settings.provider === "google" && o.edition !== "advanced" && (
                <p className="text-sm text-t3">{tr("googleTerms")}</p>
              )}
              {settings.provider === "baidu" && (
                <>
                  {toggle("useGlossary")}
                  <p className="text-sm text-t3">{tr("baiduTerms")}</p>
                </>
              )}
              {settings.provider === "caiyun" && (
                <p className="text-sm text-t3">{tr("caiyunTerms")}</p>
              )}
              {settings.provider === "deepl" && (
                <>
                  {field("context")}
                  {availableControl(advancedSupport.style, field("styleId"))}
                  {availableControl(
                    advancedSupport.formality,
                    select(
                      "formality",
                      ["defaultTone", "prefer_less", "prefer_more"],
                      "defaultTone",
                    ),
                  )}
                  {select(
                    "quality",
                    ["defaultModel", "latency_optimized", "quality_optimized"],
                    "defaultModel",
                  )}
                </>
              )}
              {(llm || settings.provider === "deepl") && (
                <fieldset
                  disabled={
                    settings.provider === "deepl" &&
                    advancedSupport.style !== true
                  }
                  className="min-w-0 disabled:opacity-60"
                >
                  <label className="block space-y-2">
                    <span>{tr("prompt")}</span>
                    <Textarea
                      aria-label={tr("prompt")}
                      value={settings.prompt}
                      onChange={(event) =>
                        setTranslationSettings({ prompt: event.target.value })
                      }
                    />
                  </label>
                </fieldset>
              )}
              {settings.provider === "deepl" && (
                <p className="text-sm text-t3">{tr("deeplInstructions")}</p>
              )}
              {settings.provider === "microsoft" && (
                <>
                  {availableControl(
                    advancedSupport.suggestedSource,
                    field("suggestedSource"),
                  )}
                  {field("category")}
                  {availableControl(
                    advancedSupport.fallback,
                    toggle("fallback", true),
                  )}
                  {select(
                    "profanity",
                    ["NoAction", "Marked", "Deleted"],
                    "NoAction",
                  )}
                </>
              )}
              {settings.provider === "youdao" && (
                <>
                  {availableControl(
                    advancedSupport.domain,
                    select(
                      "domain",
                      ["general", "game", "computers", "medicine", "finance"],
                      "general",
                    ),
                  )}
                  {availableControl(
                    advancedSupport.fallback,
                    toggle("fallback", true),
                  )}
                  <p className="text-sm text-t3">{tr("youdaoDomain")}</p>
                </>
              )}
              {settings.provider === "http" && (
                <>
                  {field("authHeader", "Authorization")}
                  {field("authPrefix", "Bearer ")}
                </>
              )}
              {["gemini", "claude"].includes(settings.provider) && (
                <label className="block space-y-2">
                  <span>{tr("endpoint")}</span>
                  <Input
                    aria-label={tr("endpoint")}
                    value={settings.endpoint}
                    onChange={(event) =>
                      setTranslationSettings({ endpoint: event.target.value })
                    }
                  />
                </label>
              )}
            </details>
          )}
        </section>
        <section className={section} aria-labelledby="translation-test-title">
          <h2 id="translation-test-title" className="font-semibold">
            {tr("test")}
          </h2>
          <Textarea
            aria-label={tr("input")}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <Button
            disabled={busy || !text.trim() || !validPair}
            onClick={() => void test()}
          >
            {tr("test")}
          </Button>
          {testError && (
            <p role="alert" className="break-words text-sm text-danger">
              {translationError(testError)}
            </p>
          )}
          {result && (
            <p
              lang={settings.target}
              className="whitespace-pre-wrap break-words rounded-lg bg-raised p-3"
            >
              {result}
            </p>
          )}
        </section>
        <p className="text-sm text-t3">{tr("privacy")}</p>
      </div>
    </section>
  );
}

export function TranslationNotice({ onSettings, onTemplates }: { onSettings: () => void; onTemplates?: () => void }) {
  useUiLanguage();
  const error = useTranslation((state) => state.error);
  if (!isTranslationLanguageError(error) && error!=="templateUnavailable") return null;
  return (
    <div role="alert" className="window-material-notice">
      <span>{translationError(error)}</span>
      <Button variant="outline" onClick={error === "templateUnavailable" ? onTemplates ?? onSettings : onSettings}>
        {error === "templateUnavailable" ? uiText("voiceTemplate.open") : tr("openSettings")}
      </Button>
      <Button
        variant="outline"
        aria-label={uiText("common.close")}
        onClick={() => useTranslation.setState({ error: "" })}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
}
