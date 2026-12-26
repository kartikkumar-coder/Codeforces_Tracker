import { cloneElement, isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DonutChart } from '@/shared/components/charts/DonutChart';

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children, { width: 400, height: 280 })
        : children,
  };
});

const slices = [
  { name: 'OK', value: 3379, color: 'rgb(var(--chart-verdict-ok))' },
  { name: 'WRONG_ANSWER', value: 768, color: 'rgb(var(--chart-verdict-wrong-answer))' },
];

describe('DonutChart', () => {
  it('renders a real chart surface', () => {
    const { container } = render(<DonutChart data={slices} />);
    expect(container.querySelector('.recharts-surface')).not.toBeNull();
  });

  it('names the chart', () => {
    const { container } = render(<DonutChart data={slices} title="Submission verdicts" />);
    expect(screen.getByRole('group', { name: 'Submission verdicts' })).toBeTruthy();
    expect(container.querySelector('.recharts-surface title')?.textContent).toBe('Submission verdicts');
  });

  it('prints the count and the share for every slice', () => {
    const { container } = render(<DonutChart data={slices} />);
    const text = container.textContent ?? '';
    expect(text).toContain('OK');
    expect(text).toContain('81.5%');
    expect(text).not.toContain('NaN');
  });

  it('shows the total in the centre', () => {
    const { container } = render(<DonutChart data={slices} centerLabel="Submissions" />);
    expect(container.textContent).toContain('4,147');
  });

  it('shows the empty state instead of a zero-valued ring', () => {
    const { container } = render(
      <DonutChart
        data={[
          { name: 'OK', value: 0, color: 'rgb(var(--chart-verdict-ok))' },
          { name: 'WRONG_ANSWER', value: 0, color: 'rgb(var(--chart-verdict-wrong-answer))' },
        ]}
      />
    );
    expect(container.querySelector('.recharts-surface')).toBeNull();
    expect(document.body.innerHTML).not.toContain('NaN');
    expect(container.textContent).toContain('No submissions to break down yet.');
  });
});
