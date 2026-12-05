import {
  getDiagnosticContext,
  sanitizeDiagnosticString,
} from "../diagnostics/diagnosticLogger";

export function uiErrorDetails(error: unknown, componentStack?: string) {
  const stack = error instanceof Error ? error.stack : undefined;
  const safeStack = (value?: string) =>
    value
      ?.split("\n")
      .filter((line) => sanitizeDiagnosticString(line))
      .slice(0, 40)
      .join("\n")
      .slice(0, 6000);
  return {
    message: sanitizeDiagnosticString(
      error instanceof Error ? error.message : String(error),
    )?.slice(0, 240),
    stack: safeStack(stack),
    componentStack: safeStack(componentStack),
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
