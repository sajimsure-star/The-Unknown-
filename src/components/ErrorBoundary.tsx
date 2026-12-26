import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = 'An unexpected error occurred while loading this section.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = parsed.error.includes('permission-denied')
          ? 'Access was denied by security rules. Please try again later.'
          : parsed.error;
      }
    } catch {
      if (error.message && error.message.length < 220) {
        readable = error.message;
      }
    }
    return { hasError: true, errorMessage: readable };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-8 max-w-2xl border border-[#731820]/80 bg-[#120608]/95 p-6 text-center text-[#e8ded9] shadow-[0_14px_40px_rgba(0,0,0,0.8)]"
        >
          <AlertTriangle className="mx-auto mb-3 h-7 w-7 text-[#e01b24]" aria-hidden="true" />
          <h3 className="font-[family-name:var(--font-display)] text-lg font-bold tracking-[0.12em] uppercase text-[#ff5a63]">
            {this.props.fallbackTitle ?? 'Section Unavailable'}
          </h3>
          <p className="mt-2 text-sm text-[#c8bdb7]">{this.state.errorMessage}</p>
          <button
            type="button"
            onClick={this.handleReset}
            className="mt-5 inline-flex min-h-[40px] items-center gap-2 border border-[#731820] bg-[#1e0a0d] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-semibold uppercase tracking-[0.14em] text-[#f2eae6] transition-colors hover:border-[#e01b24] hover:bg-[#2c0e12] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
