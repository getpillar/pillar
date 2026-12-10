import React from "react";
import * as Sentry from "@sentry/react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorId: string | null;
}

function generateErrorReferenceId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `ERR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  }
  return `ERR-${Date.now().toString(36).toUpperCase()}`;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorId: null };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return {
      hasError: true,
      errorId: generateErrorReferenceId(),
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    const fallbackRef = this.state.errorId || generateErrorReferenceId();
    let sentryEventId: string | undefined;

    try {
      const captured = Sentry.captureException(error, {
        extra: {
          componentStack: errorInfo.componentStack,
          correlationId: fallbackRef,
        },
      });
      if (typeof captured === "string" && captured.trim().length > 0) {
        sentryEventId = captured;
      }
    } catch {
      // Ignore telemetry transport errors while still showing fallback ID
    }

    const resolvedId = sentryEventId || fallbackRef;
    if (resolvedId !== this.state.errorId) {
      this.setState({ errorId: resolvedId });
    }

    console.error(
      `[ErrorBoundary] Uncaught error (ref=${resolvedId}):`,
      error,
      errorInfo,
    );
  }

  handleReset = () => {
    this.setState({ hasError: false, errorId: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div
          role="alert"
          className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0A0A0A] p-8 text-center"
        >
          <div className="text-5xl" aria-hidden="true">
            ⚠️
          </div>
          <h1 className="text-2xl font-bold text-white">
            Something went wrong
          </h1>
          <p className="max-w-md text-[#94A3B8]">
            An unexpected error occurred. Please try refreshing the page or
            contact support with the reference ID below if the problem persists.
          </p>
          {this.state.errorId && (
            <div className="mt-2 rounded bg-[#111111] border border-[#2A2A2A] px-4 py-2 text-xs text-[#CBD5E1] font-mono">
              Reference ID:{" "}
              <span className="text-white font-semibold select-all">
                {this.state.errorId}
              </span>
            </div>
          )}
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={this.handleReset}
              className="px-6 py-2 bg-[#A68B5B] text-[#0A0A0A] text-sm font-medium tracking-wide uppercase transition-colors hover:bg-[#8A7048] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0A]"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2 border border-[#3A3A3A] text-[#E1E1E1] text-sm font-medium tracking-wide uppercase transition-colors hover:bg-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A68B5B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0A0A]"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
