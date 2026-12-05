import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MetricTile } from '@/components/stats/MetricTile';
import type { MetricSpec } from '@/components/stats/types';

const countUpState = vi.hoisted(() => ({ rawValue: null as number | null }));

vi.mock('@/hooks/useCountUp', () => ({
  useCountUp: (endValue: number) => ({
    count: Math.round(countUpState.rawValue ?? endValue).toLocaleString(),
    rawValue: countUpState.rawValue ?? endValue,
    start: () => undefined,
    reset: () => undefined,
    isAnimating: countUpState.rawValue !== null,
  }),
}));

const REFERENCE_LABEL = 'Best rating against the Legendary Grandmaster threshold';

const baseSpec: MetricSpec = {
  id: 'problems-solved',
  label: 'Problems solved',
  value: 1234,
  unit: 'problems',
  baseline: 'of 1,300 attempted',
  encoding: 'reference',
  reference: { value: 1234, max: 1300, tone: 'primary', label: REFERENCE_LABEL },
};

beforeEach(() => {
  countUpState.rawValue = null;
});

describe('MetricTile', () => {
  it('renders the value, the unit and the baseline', () => {
    render(<MetricTile spec={baseSpec} />);
    expect(screen.getByText(baseSpec.value.toLocaleString())).toBeTruthy();
    expect(screen.getByText('problems')).toBeTruthy();
    expect(screen.getByText('of 1,300 attempted')).toBeTruthy();
  });

  it('renders a proportion meter for meter encoding', () => {
    render(
      <MetricTile
        spec={{
          ...baseSpec,
          encoding: 'meter',
          meter: { value: 1234, max: 1300, tone: 'primary', label: 'Solved of attempted' },
        }}
      />
    );
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('renders a delta chip whose glyph and name carry the direction', () => {
    const { container } = render(
      <MetricTile
        spec={{
          ...baseSpec,
          encoding: 'delta',
          delta: { value: 12, tone: 'positive', suffix: 'rating' },
        }}
      />
    );
    const glyph = container.querySelector('[data-delta] span[aria-hidden="true"]');
    expect(glyph?.textContent).toBe('▲');
    expect(screen.getByLabelText(/increase/i)).toBeTruthy();
  });

  it('renders one spark bar per point for spark encoding', () => {
    const { container } = render(
      <MetricTile
        spec={{
          ...baseSpec,
          encoding: 'spark',
          spark: { points: [3, 5, 2, 4], tone: 'primary', label: 'Rating history', baseline: 0 },
        }}
      />
    );
    expect(container.querySelectorAll('rect')).toHaveLength(4);
  });

  it('renders no meter or spark for a delta metric', () => {
    const { container } = render(
      <MetricTile
        spec={{
          ...baseSpec,
          encoding: 'delta',
          delta: { value: 12, tone: 'positive', suffix: 'rating' },
        }}
      />
    );
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(container.querySelectorAll('rect')).toHaveLength(0);
  });

  it('exposes the metric id on the root element', () => {
    const { container } = render(<MetricTile spec={baseSpec} />);
    expect(container.querySelector('[data-metric="problems-solved"]')).not.toBeNull();
  });

  it('shows the numerator over the denominator for stacked encoding', () => {
    render(
      <MetricTile
        spec={{
          ...baseSpec,
          encoding: 'stacked',
          meter: { value: 1234, max: 1300, tone: 'primary', label: 'Solved of attempted' },
        }}
      />
    );
    expect(screen.getByText(`${(1234).toLocaleString()} of ${(1300).toLocaleString()}`)).toBeTruthy();
  });

  it('shows an em dash when the unit or the baseline is empty', () => {
    render(<MetricTile spec={{ ...baseSpec, unit: '', baseline: '' }} />);
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('formats the real value so a custom formatter never sees a fractional intermediate', () => {
    countUpState.rawValue = 617.5;
    const format = vi.fn((value: number) => `~${value.toLocaleString()}`);
    render(<MetricTile spec={{ ...baseSpec, format }} />);
    expect(format).toHaveBeenCalledWith(baseSpec.value);
    expect(screen.getByText(`~${baseSpec.value.toLocaleString()}`)).toBeTruthy();
    expect(screen.queryByText(countUpState.rawValue.toLocaleString())).toBeNull();
  });

  it('animates the default value through the count-up hook', () => {
    countUpState.rawValue = 617.5;
    render(<MetricTile spec={baseSpec} />);
    expect(screen.getByText('618')).toBeTruthy();
    expect(screen.queryByText('617.5')).toBeNull();
  });

  it('renders a whole number while the count-up runs, never a fractional value', () => {
    countUpState.rawValue = 3407.774;
    render(<MetricTile spec={{ ...baseSpec, value: 3407 }} />);
    expect(screen.getByText('3,408')).toBeTruthy();
    expect(screen.queryByText('3,407.774')).toBeNull();
    const tile = screen.getByLabelText(/Problems solved:/);
    expect(tile.textContent).not.toContain('.');
  });

  it('renders the reference scale label as visible text', () => {
    render(<MetricTile spec={baseSpec} />);
    expect(screen.getByText(REFERENCE_LABEL)).toBeTruthy();
  });
});
