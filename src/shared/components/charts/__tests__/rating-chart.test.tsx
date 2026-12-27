import { cloneElement, isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RatingChart } from '@/shared/components/charts/RatingChart';

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children, { width: 800, height: 300 })
        : children,
  };
});

const points = [
  { label: 'Codeforces Round 900', rating: 2100, change: 0, date: 1700000000 },
  { label: 'Codeforces Round 901', rating: 2250, change: 150, date: 1700600000 },
  { label: 'Codeforces Round 902', rating: 2650, change: 400, date: 1701200000 },
  { label: 'Codeforces Round 903', rating: 2500, change: -150, date: 1701800000 },
];

describe('RatingChart', () => {
  it('anchors endpoint dates inside the chart bounds', () => {
    const { container } = render(<RatingChart data={points} />);
    const ticks = Array.from(container.querySelectorAll('text[font-family="JetBrains Mono Variable, monospace"]'));
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks[0]).toHaveAttribute('text-anchor', 'start');
    expect(ticks.at(-1)).toHaveAttribute('text-anchor', 'end');
  });

  it('renders a real chart surface', () => {
    const { container } = render(<RatingChart data={points} />);
    expect(container.querySelector('.recharts-surface')).not.toBeNull();
  });

  it('draws the rating series exactly once', () => {
    const { container } = render(<RatingChart data={points} />);
    expect(container.querySelectorAll('.recharts-area-curve')).toHaveLength(1);
    expect(container.querySelectorAll('.recharts-line-curve')).toHaveLength(0);
  });

  it('never stacks a label at the chart origin', () => {
    const { container } = render(<RatingChart data={points} />);
    expect(container.querySelectorAll('text[x="0"][y="0"]')).toHaveLength(0);
  });

  it('gives the surface an accessible name and a chart title', () => {
    const { container } = render(<RatingChart data={points} title="Rating progress" />);
    expect(screen.getByRole('group', { name: 'Rating progress' })).toBeTruthy();
    expect(container.querySelector('.recharts-surface title')?.textContent).toBe('Rating progress');
  });

  it('describes exactly what the marks mean', () => {
    const { container } = render(<RatingChart data={points} />);
    const legendText = container.textContent ?? '';
    expect(legendText).toContain('Gain 50+');
    expect(legendText).toContain('Drop 50+');
    expect(legendText).toContain('Peak');
    expect(legendText).not.toContain('GM/IGM');
    expect(legendText).not.toContain('Master+');
  });

  it('colours a milestone by its change, matching the legend', () => {
    const { container } = render(<RatingChart data={points} />);
    expect(container.querySelector('[fill="rgb(var(--success))"]')).not.toBeNull();
    expect(container.querySelector('[fill="rgb(var(--destructive))"]')).not.toBeNull();
  });

  it('keeps a flat series readable', () => {
    const { container } = render(
      <RatingChart data={[{ label: 'Only', rating: 1500, change: 0, date: 1700000000 }]} />
    );
    const ticks = Array.from(container.querySelectorAll('.recharts-cartesian-axis-tick-value'));
    expect(ticks.length).toBeGreaterThan(1);
    for (const tick of ticks) {
      const value = Number(tick.textContent?.replace(/[^0-9.-]/g, ''));
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps a single-point chart endpoint anchored inside the plot', () => {
    const { container } = render(
      <RatingChart data={[{ label: 'First contest', rating: 1500, change: 500, date: 1700000000 }]} />
    );
    const tick = container.querySelector('text[font-family="JetBrains Mono Variable, monospace"]');
    expect(tick).toHaveAttribute('text-anchor', 'start');
    expect(tick).not.toHaveAttribute('text-anchor', 'middle');
  });

  it('limits printed milestone labels for dense histories', () => {
    const denseHistory = Array.from({ length: 120 }, (_, index) => ({
      label: `Round ${index + 1}`,
      rating: 1200 + ((index * 71) % 900),
      change: index % 2 === 0 ? 120 : -110,
      date: 1700000000 + index * 86400,
    }));
    const { container } = render(<RatingChart data={denseHistory} />);
    expect(container.querySelectorAll('.recharts-reference-dot')).toHaveLength(8);
    expect(container.querySelectorAll('.recharts-label')).toHaveLength(0);
  });

  it('shows the empty state without data', () => {
    const { container } = render(<RatingChart data={[]} />);
    expect(container.querySelector('.recharts-surface')).toBeNull();
    expect(container.textContent).toContain('No rated contests yet.');
  });

  it('reports an unusable rating value instead of drawing it', () => {
    const { container } = render(
      <RatingChart data={[{ label: 'Broken', rating: Number.NaN, change: 0, date: 1700000000 }]} />
    );
    expect(container.querySelector('.recharts-surface')).toBeNull();
    expect(container.textContent).toContain('not a number');
  });
});
