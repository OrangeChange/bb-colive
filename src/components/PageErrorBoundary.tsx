import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./shadcn/button";
import { uiText } from "../i18n";
import { recordUiFailure } from "../runtime/uiFailure";

export class PageErrorBoundary extends Component<
  { page: string; active?: boolean; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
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
    if (!this.state.failed) return this.props.children;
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
