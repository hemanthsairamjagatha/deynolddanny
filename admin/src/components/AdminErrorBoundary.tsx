import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class AdminErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
      errorInfo: null,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ errorInfo });
    console.error('[Commerce OS ErrorBoundary caught error]:', error, errorInfo);

    const errStr = String(error?.message || error || '');
    const isChunkError =
      /Failed to fetch dynamically imported module/i.test(errStr) ||
      /Loading chunk [\d]+ failed/i.test(errStr) ||
      /error loading dynamically imported module/i.test(errStr) ||
      /Importing a module script failed/i.test(errStr) ||
      /NetworkError when attempting to fetch resource/i.test(errStr);

    if (isChunkError && typeof window !== 'undefined') {
      const reloadKey = 'admin_chunk_reload_' + window.location.pathname;
      if (!sessionStorage.getItem(reloadKey)) {
        sessionStorage.setItem(reloadKey, 'true');
        console.warn('[Commerce OS ErrorBoundary] Chunk failure detected. Reloading latest bundle...');
        window.location.reload();
      }
    }
  }

  handleReload = () => {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('admin_chunk_reload_' + window.location.pathname);
      }
    } catch {
      // ignore
    }
    window.location.reload();
  };

  handleGoDashboard = () => {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('admin_chunk_reload_' + window.location.pathname);
      }
    } catch {
      // ignore
    }
    window.location.href = '/admin/dashboard';
  };

  render() {
    if (this.state.hasError) {
      const isChunkError =
        /Failed to fetch dynamically imported module/i.test(this.state.error?.message || '') ||
        /Loading chunk/i.test(this.state.error?.message || '');

      return (
        <div className="min-h-[50vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-ink-200 rounded-2xl p-8 text-center shadow-lg">
            <div className="w-12 h-12 mx-auto rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-4">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
              </svg>
            </div>
            
            <p className="text-[10px] uppercase tracking-[0.25em] font-semibold text-amber-700">
              {isChunkError ? 'Update Available' : 'Display Notice'}
            </p>
            <h2 className="text-xl font-display font-semibold text-ink-900 mt-1">
              {isChunkError ? 'New Commerce OS Update' : (this.props.fallbackTitle || 'Unable to Load Section')}
            </h2>
            <p className="text-sm text-ink-500 mt-2 leading-relaxed">
              {isChunkError
                ? 'A new version of the Commerce OS was deployed. Click below to refresh and load the latest updates.'
                : 'A temporary display issue occurred while loading this view. You can reload this section or return to the dashboard.'}
            </p>

            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-ink-900 text-white text-xs font-semibold hover:bg-ink-800 transition-colors shadow-sm cursor-pointer"
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleGoDashboard}
                className="w-full sm:w-auto px-5 py-2.5 rounded-lg border border-ink-200 text-ink-700 text-xs font-semibold hover:bg-ink-50 transition-colors cursor-pointer"
              >
                Go to Dashboard
              </button>
            </div>

            {this.state.error && !isChunkError && (
              <details className="mt-6 text-left border-t border-ink-100 pt-3">
                <summary className="text-[11px] text-ink-400 cursor-pointer hover:text-ink-600 font-mono">
                  Technical Details
                </summary>
                <pre className="mt-2 p-2 bg-ink-50 rounded text-[10px] text-red-700 font-mono overflow-x-auto whitespace-pre-wrap">
                  {this.state.error.toString()}
                </pre>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default AdminErrorBoundary;
