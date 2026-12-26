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
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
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
    this.setState({ hasError: false, error: null, errorInfo: null });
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
                  We encountered an unexpected error. Our team has been notified.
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
                <Button
                  onClick={() => window.location.reload()}
                  leftIcon={<Home className="w-4 h-4" />}
                  variant="ghost"
                >
                  Go Home
                </Button>
              </div>

              <Button
                onClick={() => {
                  const errorReport = {
                    message: error?.message,
                    stack: error?.stack,
                    componentStack: this.state.errorInfo?.componentStack,
                    timestamp: new Date().toISOString(),
                    userAgent: navigator.userAgent,
                    url: window.location.href,
                  };
                  navigator.clipboard.writeText(JSON.stringify(errorReport, null, 2));
                }}
                variant="ghost"
                size="sm"
                leftIcon={<Bug className="w-3 h-3" />}
              >
                Copy Error Report
              </Button>
            </CardContent>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}