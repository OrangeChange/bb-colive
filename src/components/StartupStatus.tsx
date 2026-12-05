import { Button } from "./shadcn/button";
import { uiText } from "../i18n";

export function StartupStatus({ failed = false }: { failed?: boolean }) {
  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg p-6 text-t2"
      role={failed ? "alert" : "status"}
    >
      <p>{uiText(failed ? "runtime.startFailed" : "runtime.loading")}</p>
      {failed && (
        <Button variant="outline" onClick={() => window.location.reload()}>
          {uiText("common.retry")}
        </Button>
      )}
    </main>
  );
}
export function StartupServiceNotice() {
  return (
    <div
      className="fixed bottom-3 left-1/2 z-50 flex max-w-[calc(100vw_-_24px)] -translate-x-1/2 items-center gap-3 rounded-md border border-line bg-surface p-3 text-t2"
      role="alert"
    >
      <span>{uiText("runtime.servicesFailed")}</span>
      <Button variant="outline" onClick={() => window.location.reload()}>
        {uiText("runtime.reopen")}
      </Button>
    </div>
  );
}
