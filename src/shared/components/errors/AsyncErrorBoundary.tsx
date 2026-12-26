import { Component, type ReactNode } from 'react';
import { useState, useCallback } from 'react';
import { ErrorBoundary } from '@/shared/components/errors/ErrorBoundary';

interface AsyncErrorBoundaryState {
  error: Error | null;
}

export interface AsyncErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error) => void;
}

export class AsyncErrorBoundary extends Component<AsyncErrorBoundaryProps, AsyncErrorBoundaryState> {
  state: AsyncErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AsyncErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    this.setState({ error });
    this.props.onError?.(error);
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <ErrorBoundary
          fallback={
            <div className="min-h-screen flex items-center justify-center p-4">
              <div className="max-w-md w-full text-center space-y-4">
                <div className="w-12 h-12 mx-auto rounded-full bg-[rgb(var(--destructive))]/10 flex items-center justify-center">
                  <svg className="w-6 h-6 text-[rgb(var(--destructive))]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                </div>
                <h2 className="text-lg font-bold text-[rgb(var(--foreground))]">Failed to load</h2>
                <p className="text-[rgb(var(--muted-foreground))]">An error occurred while loading this component.</p>
                <button
                  onClick={this.reset}
                  className="px-4 py-2 bg-[rgb(var(--primary))] text-white rounded-lg hover:opacity-90 transition-opacity"
                >
                  Retry
                </button>
              </div>
            </div>
          }
        >
          {this.props.children}
        </ErrorBoundary>
      );
    }

    return this.props.children;
  }
}

// Wrapper for suspense-like async boundaries
export function withErrorBoundary<P extends object>(
  Component: React.ComponentType<P>,
  errorBoundaryProps?: Omit<AsyncErrorBoundaryProps, 'children'>
) {
  return function WithErrorBoundary(props: P) {
    return (
      <AsyncErrorBoundary {...errorBoundaryProps}>
        <Component {...props} />
      </AsyncErrorBoundary>
    );
  };
}

// Hook for handling async errors in components
export function useAsyncErrorHandler() {
  const [error, setError] = useState<Error | null>(null);

  const handleError = useCallback((err: Error) => {
    setError(err);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const execute = useCallback(
    async <T,>(asyncFn: () => Promise<T>): Promise<T | null> => {
      try {
        clearError();
        return await asyncFn();
      } catch (err) {
        handleError(err instanceof Error ? err : new Error(String(err)));
        return null;
      }
    },
    [handleError, clearError]
  );

  return { error, handleError, clearError, execute };
}