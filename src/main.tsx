import { PageErrorBoundary } from "./components/PageErrorBoundary";
import { StartupStatus, StartupServiceNotice } from "./components/StartupStatus";
import { recordUiFailure } from "./runtime/uiFailure";
import "./brandMigration.ts";
import React from "react";
import { initializeUiLanguage } from "./i18n/runtime.ts";
import ReactDOM from "react-dom/client";
import "./shadcn.css";
import { invoke } from "@tauri-apps/api/core";
import { installInteractionPolicy } from "./uiInteraction";
import { createDiagnosticContext, flushAllDiagnosticLogs, getDiagnosticContext } from "./diagnostics/diagnosticLogger.ts";
import { renderDiagnosticLogger } from "./diagnostics/renderLogger.ts";
import { recordFeatureActivity, type FeatureDiagnosticStage } from "./diagnostics/featureDiagnostics.ts";
import { installWindowDiagnosticReceiver, installWindowDiagnosticSender, stopWindowDiagnosticBridge } from "./diagnostics/windowDiagnosticBridge.ts";
import { isEventWindowKind } from './windows/eventWindowChannels';

installInteractionPolicy(document);

// 副窗口按原生标签加载共享事件窗口。
// 不带参数默认 main
const windowType = new URLSearchParams(window.location.search).get("window") || "main";
if (windowType === "display") document.documentElement.dataset.window = "display";
if (isEventWindowKind(windowType) && windowType !== 'display') document.documentElement.dataset.window = "gift";

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
const startupIssues: unknown[] = [];
async function startService<T>(name: string, start: () => Promise<T>): Promise<T | undefined> {
  try { return await start(); }
  catch (error) { startupIssues.push(error); recordUiFailure(name,error); return undefined; }
}
root.render(<StartupStatus />);

async function mount() {
  if (isEventWindowKind(windowType)) await installWindowDiagnosticSender(windowType);
  else createDiagnosticContext({ invoke: (command, args) => invoke(command, args) });
  const rendersEvents = windowType === "main" || isEventWindowKind(windowType) || windowType === "native-style-preview";
  await Promise.all([
    initializeUiLanguage(),
    ...(rendersEvents ? [
      import("./compat/blivechat/register.tsx"),
      import("./compat/openlive/register.tsx"),
      import("./compat/laplace/register.tsx"),
    ] : []),
  ]);
  await startService('diagnostics', async () => (await import('./diagnostics/collectionRuntime.ts')).initializeDiagnosticCollection(windowType === 'main'));
  if (rendersEvents) {
    await startService("translation", async () => (await import("./translation/runtime.ts")).initializeTranslationRuntime(windowType === "main"));
  }
  let Component: React.ComponentType;
  let ObsExternalValidation: React.ComponentType | undefined;
  if (windowType === "app-update") {
    (await import("./theme.ts")).initTheme();
    Component = (await import("./updates/UpdateProgressWindow")).UpdateProgressWindow;
  } else if (windowType === "debug-control") {
    (await import("./theme.ts")).initTheme();
    Component = (await import("./debug/DebugControlWindow.tsx")).DebugControlWindow;
  } else if (isEventWindowKind(windowType)) {
    (await import("./theme.ts")).initTheme();
    const { FloatingEventWindow } = await import("./windows/FloatingEventWindow");
    Component = () => <FloatingEventWindow kind={windowType} />;
  } else if (windowType === "native-style-preview") {
    Component = (await import("./components/NativeStylePreviewWindow.tsx")).NativeStylePreviewWindow;

  } else {
    await startService("diagnostics", () => installWindowDiagnosticReceiver({
      recordApp: (input) => {
        if (typeof input.data?.featureId === "string" && typeof input.data.stage === "string") {
          recordFeatureActivity(input.data.featureId, input.data.stage as FeatureDiagnosticStage, input.outcome, "app");
        }
        return getDiagnosticContext().record(input);
      },
      recordRender: (input) => {
        if ("featureId" in input) {
          recordFeatureActivity(input.featureId, input.stage as FeatureDiagnosticStage, input.outcome, "render");
          return renderDiagnosticLogger.recordFeature(input);
        }
        return renderDiagnosticLogger.record(input);
      },
      flushLogs: flushAllDiagnosticLogs,
    }));
    const stopDebugControl = await startService("debug-control", async () => (await import("./debug/debugControlBridge")).startDebugControlHost()) ?? (() => {});
    window.addEventListener("beforeunload", stopDebugControl, { once: true });
    if (import.meta.hot) import.meta.hot.dispose(stopDebugControl);
    await startService("obs", async () => (await import("./obs/obsService.ts")).startObsHost());
    const [app, validation] = await Promise.all([import("./App"), import("./obs/ObsExternalValidation.tsx")]);
    Component = app.default;
    ObsExternalValidation = validation.ObsExternalValidation;
    await startService("updates", async () => (await import("./updates/store")).initializeSoftwareUpdates());
  }
  root.render(
    <React.StrictMode>
      <PageErrorBoundary page={windowType}><Component /></PageErrorBoundary>
      {ObsExternalValidation && <PageErrorBoundary page="obs-validation"><ObsExternalValidation /></PageErrorBoundary>}
      {startupIssues.length > 0 && <StartupServiceNotice />}
    </React.StrictMode>,
  );
}
void mount().catch(error => { recordUiFailure("startup",error); root.render(<StartupStatus failed />); });
if (import.meta.hot) import.meta.hot.dispose(stopWindowDiagnosticBridge);
