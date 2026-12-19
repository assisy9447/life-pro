import React from "react";

interface State {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "Something went wrong.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("App ErrorBoundary:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex h-screen w-screen items-center justify-center p-6"
          style={{ background: "var(--dl-bg)", color: "var(--dl-ink)" }}
        >
          <div
            className="w-full max-w-[420px] rounded-[24px] border p-6 text-center shadow-xl"
            style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
          >
            <h1 className="dl-display text-[28px]">Something paused</h1>
            <p className="mt-2 text-[13.5px] text-[var(--dl-ink-3)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="dl-btn dl-btn-sm dl-btn-primary mt-5"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
