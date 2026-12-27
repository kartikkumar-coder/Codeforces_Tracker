import { describe, expect, it, vi } from 'vitest';
import { Component, type ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { RouteLoadBoundary } from '@/app/components/RouteLoadBoundary';
import { isRouteChunkError } from '@/app/routeLoading';

class CatchOtherErrors extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p>Other error</p> : this.props.children; }
}

function Fail({ message }: { message: string }): never { throw new Error(message); }

describe('route loading recovery', () => {
  it('recognizes browser chunk failures without swallowing unrelated errors', () => {
    for (const message of ['Failed to fetch dynamically imported module: /assets/page.js',
      'Importing a module script failed.', 'Loading chunk 42 failed']) {
      expect(isRouteChunkError(new Error(message))).toBe(true);
    }
    expect(isRouteChunkError(new Error('Failed to calculate statistics'))).toBe(false);
    expect(isRouteChunkError(null)).toBe(false);
  });

  it('offers document reload for a failed chunk and allows a new route to render', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { rerender } = render(<RouteLoadBoundary key="first"><Fail message="Failed to fetch dynamically imported module" /></RouteLoadBoundary>);
      expect(screen.getByRole('alert')).toHaveTextContent('Check your connection');
      expect(screen.getByRole('button', { name: 'Reload page' })).toBeEnabled();
      rerender(<RouteLoadBoundary key="second"><p>Next view</p></RouteLoadBoundary>);
      expect(screen.getByText('Next view')).toBeInTheDocument();
    } finally { log.mockRestore(); }
  });

  it('passes application errors to the outer error boundary', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<CatchOtherErrors><RouteLoadBoundary><Fail message="Invalid statistics" /></RouteLoadBoundary></CatchOtherErrors>);
      expect(screen.getByText('Other error')).toBeInTheDocument();
    } finally { log.mockRestore(); }
  });
});
