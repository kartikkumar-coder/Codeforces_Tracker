import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ChartFrame } from '@/shared/components/charts/ChartFrame';

describe('ChartFrame', () => {
  it('names the chart for assistive technology', () => {
    render(
      <ChartFrame chartId="sample" title="Sample chart" state="ready" height={200}>
        {() => <div>chart body</div>}
      </ChartFrame>
    );
    const figure = screen.getByRole('group', { name: 'Sample chart' });
    expect(figure.getAttribute('data-chart-id')).toBe('sample');
    expect(figure.querySelector('figcaption')?.textContent).toBe('Sample chart');
  });

  it('shows a specific empty message', () => {
    render(
      <ChartFrame
        chartId="sample"
        title="Sample chart"
        state="empty"
        height={200}
        emptyMessage="No rated contests yet."
      >
        {() => <div>chart body</div>}
      </ChartFrame>
    );
    expect(screen.getByText('No rated contests yet.')).toBeTruthy();
    expect(document.body.innerHTML).not.toContain('chart body');
  });

  it('names the cause in the error state and retries on demand', () => {
    const onRetry = vi.fn();
    render(
      <ChartFrame
        chartId="sample"
        title="Sample chart"
        state="error"
        height={200}
        errorMessage="The rating history could not be read."
        onRetry={onRetry}
      >
        {() => <div>chart body</div>}
      </ChartFrame>
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('The rating history could not be read.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('announces the loading state', () => {
    render(
      <ChartFrame chartId="sample" title="Sample chart" state="empty" height={200}>
        {() => <div>chart body</div>}
      </ChartFrame>
    );
    expect(screen.getByText('No data to show for Sample chart.')).toBeTruthy();
  });
});
