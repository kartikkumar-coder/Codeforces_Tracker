import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ErrorBoundary } from '@/shared/components/errors/ErrorBoundary';

function BrokenView(): never { throw new TypeError('private diagnostic detail'); }

describe('shared error recovery', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('offers a real home link and copies only a limited diagnostic summary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      render(<ErrorBoundary><BrokenView /></ErrorBoundary>);
      expect(screen.getByRole('link', { name: 'Go Home' })).toHaveAttribute('href', '/');
      expect(screen.queryByText(/team has been notified/i)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostic summary' }));
      await screen.findByText(/diagnostic summary copied/i);
      const report = JSON.parse(writeText.mock.calls[0][0]);
      expect(Object.keys(report).sort()).toEqual(['errorType', 'timestamp']);
      expect(report.errorType).toBe('TypeError');
      expect(JSON.stringify(report)).not.toContain('private diagnostic detail');
    } finally { vi.unstubAllGlobals(); }
  });

  it('explains clipboard failures and permits a retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      render(<ErrorBoundary><BrokenView /></ErrorBoundary>);
      const copy = screen.getByRole('button', { name: 'Copy diagnostic summary' });
      fireEvent.click(copy);
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('clipboard permissions'));
      fireEvent.click(copy);
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    } finally { vi.unstubAllGlobals(); }
  });
});
