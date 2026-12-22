import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, Phone, RefreshCw } from 'lucide-react';
import { GARAGE_INFO } from '../data/garageData';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled interface error:', error.message, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReturnHome = () => {
    this.setState({ hasError: false });
    window.location.assign('/');
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex min-h-screen items-center justify-center bg-[#09090B] px-4 py-16 text-[#F5F3EE]"
      >
        <div className="w-full max-w-lg rounded-lg border border-[#D4AF37]/35 bg-[#121216] p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-md border border-[#D4AF37]/35 bg-[#D4AF37]/10 text-[#D4AF37]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#F5F3EE]">
            Something interrupted this page
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">
            Your saved account data and bookings remain safe. Please reload the page or return to
            the home page. If the issue continues, contact our workshop desk directly.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Reload Page</span>
            </button>
            <button
              type="button"
              onClick={this.handleReturnHome}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-white/15 px-5 py-2.5 text-sm font-medium text-[#F5F3EE] transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
            >
              Return Home
            </button>
          </div>

          <p className="mt-6 border-t border-white/10 pt-5 text-xs text-[#A8A29E]">
            Need urgent assistance?{' '}
            <a
              href={GARAGE_INFO.phoneHref}
              className="inline-flex items-center gap-1 font-mono text-[#D4AF37] hover:underline"
            >
              <Phone className="h-3 w-3" aria-hidden="true" />
              <span>{GARAGE_INFO.phoneDisplay}</span>
            </a>
          </p>
        </div>
      </div>
    );
  }
}
