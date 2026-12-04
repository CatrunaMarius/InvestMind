/**
 * Limită de eroare React (ErrorBoundary) pentru captarea elegantă a excepțiilor neașteptate
 * din interfață sau din operațiile Firebase, cu mesaj clar în limba română.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'A apărut o eroare neașteptată în aplicație.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[InvestMind ErrorBoundary]', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-slate-900 dark:bg-[#090D16] dark:text-slate-100">
          <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-lg dark:border-red-900/60 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-red-50 p-2 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  A apărut o problemă neașteptată
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  Aplicația a întâmpinat o eroare de rulare sau de sincronizare a datelor. Poți reîncărca sesiunea pentru a continua.
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Reîncarcă aplicația</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
