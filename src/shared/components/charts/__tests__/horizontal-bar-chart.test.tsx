import { cloneElement, isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { HorizontalBarChart } from '@/shared/components/charts/HorizontalBarChart';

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

const bars = [
  { label: 'GNU C++17', value: 820, secondary: { label: 'accepted', value: '410 (50.0%)' } },
  { label: 'Python 3', value: 430 },
  { label: 'Rust', value: 120 },
];

describe('HorizontalBarChart', () => {
  it('renders a real chart surface', () => {
    const { container } = render(<HorizontalBarChart data={bars} />);
    expect(container.querySelector('.recharts-surface')).not.toBeNull();
  });

  it('keeps the value axis visible', () => {
    const { container } = render(<HorizontalBarChart data={bars} />);
    const ticks = Array.from(container.querySelectorAll('.recharts-cartesian-axis-tick-value'));
    expect(ticks.length).toBeGreaterThan(1);
  });

  it('announces a truncated list', () => {
    const { container } = render(<HorizontalBarChart data={bars} maxBars={2} />);
    expect(container.textContent).toContain('Top 2 of 3');
  });

  it('shows the empty state when every value is zero', () => {
    const { container } = render(
      <HorizontalBarChart
        data={[
          { label: 'GNU C++17', value: 0 },
          { label: 'Python 3', value: 0 },
        ]}
      />
    );
    expect(container.querySelector('.recharts-surface')).toBeNull();
    expect(document.body.innerHTML).not.toContain('NaN');
    expect(container.textContent).toContain('Nothing to rank yet.');
  });

  it('draws a column chart with a peak marker in the vertical layout', () => {
    const { container } = render(
      <HorizontalBarChart data={bars} orientation="vertical" showPeak />
    );
    expect(container.querySelector('.recharts-bar-rectangle')).not.toBeNull();
    expect(container.textContent).toContain('Peak');
  });

  it('keeps the input order for temporal data', () => {
    const temporal = [
      { label: 'Rust', value: 120 },
      { label: 'GNU C++17', value: 820 },
      { label: 'Python 3', value: 430 },
    ];
    const { container } = render(
      <HorizontalBarChart data={temporal} orientation="vertical" order="input" />
    );
    const categoryTicks = Array.from(
      container.querySelectorAll('text.recharts-cartesian-axis-tick-value')
    )
      .map((node) => (node.textContent || '').trim())
      .filter((text) => text.length > 0 && !/^[0-9,.]+$/.test(text));
    expect(categoryTicks[0]).toBe('Rust');
  });

  it('ranks by value when no order is given', () => {
    const temporal = [
      { label: 'Rust', value: 120 },
      { label: 'GNU C++17', value: 820 },
      { label: 'Python 3', value: 430 },
    ];
    const { container } = render(
      <HorizontalBarChart data={temporal} orientation="vertical" />
    );
    const categoryTicks = Array.from(
      container.querySelectorAll('text.recharts-cartesian-axis-tick-value')
    )
      .map((node) => (node.textContent || '').trim())
      .filter((text) => text.length > 0 && !/^[0-9,.]+$/.test(text));
    expect(categoryTicks[0]).toBe('GNU C++17');
  });

  it('renders a stacked segment when a datum carries one', () => {
    const stackedBars = [
      {
        label: 'GNU C++17',
        value: 820,
        stacked: { value: 410, color: 'rgb(var(--chart-series-2))', label: 'accepted' },
      },
      { label: 'Python 3', value: 430 },
    ];
    const { container } = render(<HorizontalBarChart data={stackedBars} />);
    expect(container.querySelectorAll('.recharts-bar').length).toBe(2);

    const { container: verticalContainer } = render(
      <HorizontalBarChart data={stackedBars} orientation="vertical" />
    );
    expect(verticalContainer.querySelectorAll('.recharts-bar').length).toBe(2);
  });

  it('keeps a single bar series when no datum is stacked', () => {
    const { container } = render(<HorizontalBarChart data={bars} />);
    expect(container.querySelectorAll('.recharts-bar').length).toBe(1);
  });
});
