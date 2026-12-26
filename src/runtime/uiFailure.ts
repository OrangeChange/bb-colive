import { getDiagnosticContext } from "../diagnostics/diagnosticLogger";

// Keep only code coordinates from local WebView assets. Raw messages and
// stack lines may contain user content, filenames or URL parameters.
function framePositions(stack?: string) {
  const positions: string[] = [];
  for (const line of stack?.split("\n", 40) ?? []) {
    const match = /^\s*at (?:[^()]* \()?(?:https?:\/\/tauri\.localhost|tauri:\/\/localhost)\/assets\/[\w.-]+-([\w-]{8})\.js:(\d{1,7}):(\d{1,8})\)?$/.exec(line);
    if (!match) continue;
    // Vite chunk suffix, line and column identify a frame in a release build.
    positions.push(match.slice(1).join(":"));
    if (positions.length === 10) break;
  }
  return positions.length ? positions.join(",") : undefined;
}

export function uiErrorDetails(error: unknown, componentStack?: string) {
  const message = error instanceof Error ? error.message : "";
  const reactCode = /^Minified React error #(\d{1,4})\b/.exec(message)?.[1];
  const failureType = reactCode === "185" || message.startsWith("Maximum update depth exceeded")
    ? "react-update-depth"
    : reactCode ? "react-error"
    : error instanceof TypeError ? "type-error"
    : error instanceof RangeError ? "range-error"
    : error instanceof ReferenceError ? "reference-error"
    : "ui-error";
  return {
    failureType,
    reactCode: reactCode ? Number(reactCode) : undefined,
    jsFrames: framePositions(error instanceof Error ? error.stack : undefined),
    componentFrames: framePositions(componentStack),
  };
}

export function recordUiFailure(
  page: string,
  error: unknown,
  componentStack?: string,
  active = true,
) {
  try {
    getDiagnosticContext().record({
      level: "error",
      subsystem: "app",
      action: "page-failure",
      outcome: "failure",
      data: {
        page,
        active,
        visibility: document.visibilityState,
        ...uiErrorDetails(error, componentStack),
      },
    });
  } catch {
    /* 诊断失败不影响页面恢复。 */
  }
}
