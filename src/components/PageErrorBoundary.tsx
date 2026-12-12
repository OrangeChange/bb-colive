import { Component, Suspense, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./shadcn/button";
import { uiText } from "../i18n";
import { recordUiFailure } from "../runtime/uiFailure";

export class PageErrorBoundary extends Component<
  { page: string; active?: boolean; eager?: boolean; children: ReactNode },
  { failed: boolean; visited: boolean }
> {
  state = { failed: false, visited: false };
  static getDerivedStateFromProps({ active }: { active?: boolean }, state: { visited: boolean }) {
    return active !== false && !state.visited ? { visited: true } : null;
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    recordUiFailure(
      this.props.page,
      error,
      info.componentStack ?? undefined,
      this.props.active !== false,
    );
  }
  render() {
    if (!this.state.failed) return this.props.active === undefined ? this.props.children : (
      <Suspense fallback={<div className="ui-empty-state ui-empty-fill" role="status">{uiText("runtime.loading")}</div>}>
        {(this.state.visited || this.props.eager) && this.props.children}
      </Suspense>
    );
    return (
      <div className="ui-empty-state ui-empty-fill" role="alert">
        <p>{uiText("runtime.pageFailed")}</p>
        <Button
          variant="outline"
          onClick={() => this.setState({ failed: false })}
        >
          {uiText("runtime.reopen")}
        </Button>
      </div>
    );
  }
}
