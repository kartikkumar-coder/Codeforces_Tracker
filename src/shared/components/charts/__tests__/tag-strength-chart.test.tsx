import { cloneElement, isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TagStrengthChart } from '@/shared/components/charts/TagStrengthChart';

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children, { width: 640, height: 280 })
        : children,
  };
});

const points = [
  { tag: 'dp', solved: 420, attempted: 520, solveRate: 80.8 },
  { tag: 'greedy', solved: 260, attempted: 410, solveRate: 63.4 },
  { tag: 'math', solved: 150, attempted: 330, solveRate: 45.5 },
  { tag: 'graphs', solved: 90, attempted: 260, solveRate: 34.6 },
  { tag: 'strings', solved: 40, attempted: 200, solveRate: 20 },
  { tag: 'brute force', solved: 10, attempted: 120, solveRate: 8.3 },
];

describe('TagStrengthChart', () => {
  it('renders one marker per plotted point', () => {
    const { container } = render(<TagStrengthChart data={points} />);
    expect(container.querySelectorAll('.recharts-scatter-symbol').length).toBe(points.length);
  });

  it('keeps the 50% solve rate reference line', () => {
    const { container } = render(<TagStrengthChart data={points} />);
    expect(container.textContent).toContain('50% solve rate');
  });

  it('shows the your solve rate line only when an overall rate is supplied', () => {
    const withRate = render(<TagStrengthChart data={points} overallSolveRate={42} />);
    expect(withRate.container.textContent).toContain('your solve rate');

    const withoutRate = render(<TagStrengthChart data={points} />);
    expect(withoutRate.container.textContent).not.toContain('your solve rate');
  });

  it('shows the empty state instead of an empty scatter plot', () => {
    const { container } = render(<TagStrengthChart data={[]} />);
    expect(container.querySelector('.recharts-surface')).toBeNull();
    expect(container.textContent).toContain('No tag activity yet.');
  });

  it('shows the empty state when no tag was attempted', () => {
    const { container } = render(
      <TagStrengthChart
        data={[{ tag: 'dp', solved: 0, attempted: 0, solveRate: 0 }]}
      />
    );
    expect(container.querySelector('.recharts-surface')).toBeNull();
    expect(container.textContent).toContain('No tag activity yet.');
  });

  it('names the chart for assistive technology', () => {
    const { container } = render(<TagStrengthChart data={points} title="Tag strength" />);
    expect(screen.getByRole('group', { name: 'Tag strength' })).toBeTruthy();
    expect(container.querySelector('[data-chart-id="tag-strength"]')).not.toBeNull();
    expect(container.querySelector('.recharts-surface title')?.textContent).toBe('Tag strength');
  });

  it('never renders a NaN value', () => {
    const { container } = render(<TagStrengthChart data={points} overallSolveRate={42} />);
    expect(container.textContent).not.toContain('NaN');
    expect(document.body.innerHTML).not.toContain('NaN');
  });
});
