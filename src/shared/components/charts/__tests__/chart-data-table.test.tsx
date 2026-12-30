import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChartDataTable } from '@/shared/components/charts/ChartDataTable';

const rows = Array.from({ length: 61 }, (_, index) => [`Round ${index + 1}`, String(index + 1000)]);

function openTable(container: HTMLElement) {
  const details = container.querySelector('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
}

describe('ChartDataTable', () => {
  it('opens a named table on demand and pages without losing the end of a dense series', () => {
    const { container } = render(<ChartDataTable title="Rating progress" columns={['Contest', 'Rating']} rows={rows} />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('View data table').tagName).toBe('SUMMARY');
    openTable(container);
    const table = screen.getByRole('table', { name: 'Rating progress data' });
    expect(within(table).getByRole('columnheader', { name: 'Contest' })).toBeTruthy();
    expect(within(table).getAllByRole('row')).toHaveLength(26);
    expect(screen.getByRole('status').textContent).toBe('Rows 1–25 of 61');
    expect(screen.getByRole('button', { name: 'Previous rows' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Next rows' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next rows' }));
    expect(screen.getByRole('status').textContent).toBe('Rows 51–61 of 61');
    expect(within(table).getByText('Round 61')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next rows' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Previous rows' }));
    expect(screen.getByRole('status').textContent).toBe('Rows 26–50 of 61');
  });

  it('clamps the page when a refreshed series shrinks', () => {
    const { container, rerender } = render(<ChartDataTable title="Ratings" columns={['Contest', 'Rating']} rows={rows} />);
    openTable(container);
    fireEvent.click(screen.getByRole('button', { name: 'Next rows' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next rows' }));
    rerender(<ChartDataTable title="Ratings" columns={['Contest', 'Rating']} rows={rows.slice(0, 2)} />);
    expect(screen.getByText('Round 1')).toBeTruthy();
    expect(screen.queryByText('Round 51')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next rows' })).toBeNull();
  });

  it('does not render an empty alternative', () => {
    const { container } = render(<ChartDataTable title="Empty" columns={['Value']} rows={[]} />);
    expect(container.firstChild).toBeNull();
  });
});
