import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCw, Sparkles } from "lucide-react";

interface AIErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackDescription?: string;
  compact?: boolean;
  onReset?: () => void;
}

interface AIErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Enterprise Graceful Degradation Error Boundary for PillarAI components.
 *
 * Catches uncaught runtime exceptions in AI modules (chat, feeds, card details)
 * and displays an isolated, reassuring fallback without crashing or disrupting
 * the core construction management platform.
 */
export class AIErrorBoundary extends Component<
  AIErrorBoundaryProps,
  AIErrorBoundaryState
> {
  constructor(props: AIErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): AIErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error(
      "[PillarAI Error Boundary] Caught AI component error:",
      error,
      errorInfo,
    );
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      const {
        fallbackTitle = "PillarAI Feature Temporarily Unavailable",
        fallbackDescription = "An error occurred while rendering this AI component. Core project operations, tasks, budgets, and schedules are unaffected.",
        compact = false,
      } = this.props;

      if (compact) {
        return (
          <div
            role="alert"
            className="p-3 rounded-lg bg-[#14120E] border border-amber-500/30 text-zinc-300 flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate text-zinc-300 font-medium">
                {fallbackTitle}
              </span>
            </div>
            <button
              onClick={this.handleReset}
              className="px-2 py-1 rounded bg-[#262016] hover:bg-[#382E1E] text-amber-300 text-[11px] font-medium flex items-center gap-1 shrink-0 transition-colors"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        );
      }

      return (
        <div
          role="alert"
          className="p-6 rounded-xl bg-gradient-to-b from-[#14120E] to-[#0A0A0A] border border-amber-500/30 text-zinc-200 shadow-xl space-y-4 max-w-lg mx-auto my-4 text-center"
        >
          <div className="mx-auto h-10 w-10 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <Sparkles className="h-5 w-5 text-amber-400" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-white tracking-tight">
              {fallbackTitle}
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-md mx-auto">
              {fallbackDescription}
            </p>
          </div>

          <div className="pt-1 flex items-center justify-center gap-3">
            <button
              onClick={this.handleReset}
              className="px-4 py-2 rounded-lg bg-[#A68B5B] hover:bg-[#B89B6A] text-black text-xs font-semibold tracking-wide transition-all active:scale-95 flex items-center gap-1.5 shadow-md"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload AI Component</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
