import { Component, type ReactNode, type ErrorInfo } from 'react';
import { AlertCircle, RefreshCw, Home, Bug } from 'lucide-react';
import { Button, Card, CardContent } from '@/shared/components/ui';

export interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  resetKeys?: unknown[];
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  copyStatus: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    errorInfo: null,
    copyStatus: null,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    this.props.onError?.(error, errorInfo);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && this.props.resetKeys) {
      const hasResetKeyChanged = this.props.resetKeys.some(
        (key, index) => key !== prevProps.resetKeys?.[index]
      );
      if (hasResetKeyChanged) {
        this.reset();
      }
    }
  }

  reset = (): void => {
    this.setState({ hasError: false, error: null, errorInfo: null, copyStatus: null });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const error = this.state.error;

      return (
        <div className="min-h-screen flex items-center justify-center p-4" role="alert">
          <Card variant="glass-strong" padding="lg" className="max-w-md w-full">
            <CardContent className="text-center space-y-6">
              <div className="w-16 h-16 mx-auto rounded-full bg-[rgb(var(--destructive))]/10 flex items-center justify-center">
                <AlertCircle className="w-8 h-8 text-[rgb(var(--destructive))]" />
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-bold text-[rgb(var(--foreground))]">
                  Something went wrong
                </h2>
                <p className="text-[rgb(var(--muted-foreground))]">
                  This view encountered an unexpected error. Try again or return to the home page.
                </p>
              </div>

              {process.env.NODE_ENV === 'development' && this.state.error && (
                <details className="text-left space-y-2 p-4 bg-[rgb(var(--secondary))] rounded-xl">
                  <summary className="font-mono text-sm cursor-pointer text-[rgb(var(--muted-foreground))]">
                    Error Details (Development)
                  </summary>
                  <pre className="mt-2 text-xs overflow-auto max-h-64 p-3 bg-[rgb(var(--background))] rounded text-[rgb(var(--foreground))]">
                    {this.state.error?.message}
                    {this.state.errorInfo?.componentStack && (
                      <>
                        {'\n\n--- Stack Trace ---\n'}
                        {this.state.errorInfo.componentStack}
                      </>
                    )}
                  </pre>
                </details>
              )}

              <div className="flex gap-3 justify-center">
                <Button
                  onClick={this.reset}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                  variant="brand"
                  glow
                >
                  Try Again
                </Button>
                <a href="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 underline focus-visible:outline-2">
                  <Home className="w-4 h-4" aria-hidden="true" /> Go Home
                </a>
              </div>

              <Button
                onClick={async () => {
                  const errorReport = {
                    errorType: error && ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError'].includes(error.name) ? error.name : 'Error',
                    timestamp: new Date().toISOString(),
                  };
                  try {
                    await navigator.clipboard.writeText(JSON.stringify(errorReport, null, 2));
                    this.setState({ copyStatus: 'Diagnostic summary copied. It excludes the page URL and error details.' });
                  } catch {
                    this.setState({ copyStatus: 'Could not copy the diagnostic summary. Check clipboard permissions.' });
                  }
                }}
                variant="ghost"
                size="sm"
                leftIcon={<Bug className="w-3 h-3" />}
              >
                Copy diagnostic summary
              </Button>
              {this.state.copyStatus && <p role="status" className="text-sm">{this.state.copyStatus}</p>}
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
