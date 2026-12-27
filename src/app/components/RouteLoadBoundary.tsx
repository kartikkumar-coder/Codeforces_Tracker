import { Component, type ReactNode } from 'react';
import { isRouteChunkError } from '@/app/routeLoading';

export class RouteLoadBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    if (!isRouteChunkError(this.state.error)) throw this.state.error;
    return (
      <div role="alert" className="space-y-3 rounded-2xl border border-[rgb(var(--card-border))] p-5">
        <h2 className="font-semibold">This view could not be loaded</h2>
        <p className="text-sm text-[rgb(var(--muted-foreground))]">Check your connection and reload the page to try again. Any locally saved drafts remain in this browser.</p>
        <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => window.location.reload()}>Reload page</button>
      </div>
    );
  }
}
