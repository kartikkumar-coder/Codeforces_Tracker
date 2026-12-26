import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { Heatmap } from '@/features/analytics/components/heatmap/Heatmap';
import { HeatmapLegend } from '@/features/analytics/components/heatmap/HeatmapLegend';

const data = {
  '2026-01-05': 3,
  '2026-02-10': 1,
};

describe('Heatmap', () => {
  it('renders a real grid with a name', () => {
    const { container } = render(<Heatmap data={data} year={2026} />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute('aria-label')).toContain('2026');
    expect(container.querySelector('svg title')?.textContent).toContain('2026');
  });

  it('reveals a tooltip when a day is hovered', () => {
    const { container } = render(<Heatmap data={data} year={2026} />);
    const activeCell = container.querySelector('rect[fill="rgb(var(--chart-heat-1) / 0.3)"]');
    expect(activeCell).not.toBeNull();

    if (activeCell) {
      fireEvent.mouseEnter(activeCell);

      const text = container.textContent ?? '';
      expect(text).toContain('1 submission');
      expect(container.querySelector('svg g rect')).not.toBeNull();
    }
  });

  it('starts the month labels at January', () => {
    const { container } = render(<Heatmap data={data} year={2026} />);
    const labels = Array.from(container.querySelectorAll('span.absolute.whitespace-nowrap'));
    expect(labels.length).toBe(12);
    expect(labels[0]?.textContent).toBe('Jan');
  });

  it('never produces a non-finite attribute', () => {
    const { container } = render(<Heatmap data={{ '2026-03-02': 0 }} year={2026} />);
    expect(container.innerHTML).not.toContain('NaN');
    expect(container.innerHTML).not.toContain('Infinity');
  });

  it('gives every element a unique id', () => {
    const { container } = render(<Heatmap data={data} year={2026} />);
    const ids = Array.from(container.querySelectorAll('[id]')).map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('HeatmapLegend', () => {
  it('prints the real maximum', () => {
    const { container } = render(<HeatmapLegend max={12} />);
    expect(container.textContent).toContain('max 12/day');
  });
});
