import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  compact?: boolean;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[CareerOS ErrorBoundary]', error, errorInfo);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { fallbackTitle = 'This section ran into an unexpected error', compact = false } = this.props;
    const detail = this.state.error?.message?.trim() || 'Something interrupted rendering this view.';

    if (compact) {
      return (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#FF7A3D]/40 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-5 h-5 text-[#FF7A3D] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-semibold text-[#101411] dark:text-[#F4F6F4]">
                {fallbackTitle}
              </div>
              <div className="text-xs text-[#58635A] dark:text-[#9AA39C] break-words">
                {detail}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-xs font-semibold hover:bg-[#a9f24e] transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      );
    }

    return (
      <div className="min-h-[320px] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#E2E7E1] dark:border-[#232924] p-6 space-y-4 text-center shadow-sm">
          <div className="w-11 h-11 rounded-2xl bg-[#FF7A3D]/15 text-[#FF7A3D] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-display font-bold text-[#101411] dark:text-[#F4F6F4]">
              {fallbackTitle}
            </h2>
            <p className="text-sm text-[#58635A] dark:text-[#9AA39C] break-words leading-relaxed">
              {detail}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#B9FF62] text-[#0B0D0C] text-sm font-semibold hover:bg-[#a9f24e] transition whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl border border-[#D4DBD3] dark:border-[#2C332D] bg-white dark:bg-[#141715] text-sm font-medium text-[#101411] dark:text-[#F4F6F4] hover:border-[#B9FF62] transition whitespace-nowrap cursor-pointer"
            >
              <span>Reload App</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
