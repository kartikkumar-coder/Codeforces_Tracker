import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProportionMeter } from '@/shared/components/stats/ProportionMeter';
import { DeltaChip } from '@/shared/components/stats/DeltaChip';
import { SparkBars } from '@/shared/components/stats/SparkBars';

describe('ProportionMeter', () => {
  it('exposes a clamped progressbar value', () => {
    render(<ProportionMeter value={150} max={100} tone="primary" label="Solve rate" />);
    const meter = screen.getByRole('progressbar');
    expect(meter.getAttribute('aria-valuenow')).toBe('100');
    expect(meter.getAttribute('aria-valuemin')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('100');
    expect(meter.getAttribute('data-meter')).toBe('Solve rate');
  });

  it('clamps a negative value to zero', () => {
    render(<ProportionMeter value={-20} max={100} tone="primary" label="Solve rate" />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });

  it('never renders NaN or Infinity when the maximum is zero', () => {
    render(<ProportionMeter value={10} max={0} tone="primary" label="Solve rate" />);
    const meter = screen.getByRole('progressbar');
    expect(meter.getAttribute('aria-valuemax')).toBe('1');
    expect(document.body.innerHTML).not.toContain('NaN');
    expect(document.body.innerHTML).not.toContain('Infinity');
  });

  it('treats a non-finite measurement as zero', () => {
    render(
      <ProportionMeter value={Number.NaN} max={Number.POSITIVE_INFINITY} tone="primary" label="Solve rate" />
    );
    const meter = screen.getByRole('progressbar');
    expect(meter.getAttribute('aria-valuenow')).toBe('0');
    expect(meter.getAttribute('aria-valuemax')).toBe('1');
    expect(document.body.innerHTML).not.toContain('NaN');
    expect(document.body.innerHTML).not.toContain('Infinity');
  });

  it('renders a reference marker and its caption', () => {
    const { container } = render(
      <ProportionMeter
        value={30}
        max={100}
        tone="success"
        label="Problems solved"
        valueLabel="30 / 100"
        reference={{ value: 80, label: 'Target' }}
      />
    );
    expect(screen.getByText('Target')).toBeTruthy();
    expect(screen.getByText('30 / 100')).toBeTruthy();
    const marker = container.querySelector('[data-reference="Target"]');
    expect(marker).not.toBeNull();
    expect(marker?.getAttribute('style')).toContain('left: 80%');
  });

  it('keeps a reference marker inside the track', () => {
    const { container } = render(
      <ProportionMeter value={10} max={100} tone="primary" label="Problems solved" reference={{ value: 500, label: 'Target' }} />
    );
    const marker = container.querySelector('[data-reference="Target"]');
    expect(marker?.getAttribute('style')).toContain('left: 100%');
  });
});

describe('DeltaChip', () => {
  it('names an increase and shows its glyph', () => {
    const { container } = render(<DeltaChip value={12} tone="positive" suffix="pts" label="Rating" />);
    const chip = container.querySelector('[data-delta="Rating"]');
    expect(chip?.querySelector('span[aria-hidden="true"]')?.textContent).toBe('▲');
    expect(screen.getByLabelText(/increase/i)).toBeTruthy();
    expect(chip?.textContent).toContain('+12');
    expect(chip?.textContent).toContain('pts');
  });

  it('names a decrease', () => {
    render(<DeltaChip value={-7} tone="negative" label="Rating" />);
    expect(screen.getByLabelText(/decrease/i)).toBeTruthy();
  });

  it('names no change for a flat delta', () => {
    const { container } = render(<DeltaChip value={0} tone="neutral" label="Rating" />);
    expect(screen.getByLabelText(/no change/i)).toBeTruthy();
    expect(container.querySelector('[data-delta="Rating"] span[aria-hidden="true"]')?.textContent).toBeTruthy();
  });

  it('uses a caller-supplied format for its number', () => {
    const { container } = render(
      <DeltaChip value={5.826} tone="positive" label="Average change" format={(value) => value.toFixed(1)} />
    );
    expect(container.querySelector('[data-delta="Average change"]')?.textContent).toContain('5.8');
  });
});

describe('SparkBars', () => {
  it('renders one bar per point', () => {
    const { container } = render(<SparkBars points={[3, 5, 2]} tone="primary" label="Contests" />);
    expect(container.querySelectorAll('rect')).toHaveLength(3);
  });

  it('renders an empty state instead of a blank chart', () => {
    const { container } = render(<SparkBars points={[]} tone="primary" label="Contests" />);
    expect(screen.getByText('No activity to chart yet.')).toBeTruthy();
    expect(container.querySelectorAll('rect')).toHaveLength(0);
    expect(container.querySelector('svg')).toBeNull();
  });

  it('summarises the series for assistive technology', () => {
    render(<SparkBars points={[120, 80, 240, 200]} tone="success" label="Rating" />);
    const summary = screen.getByRole('img').getAttribute('aria-label') ?? '';
    expect(summary).toContain('4');
    expect(summary).toContain('first 120');
    expect(summary).toContain('last 200');
    expect(summary).toContain('min 80');
    expect(summary).toContain('max 240');
  });

  it('draws negative values below the baseline', () => {
    const { container } = render(<SparkBars points={[2, -3]} tone="destructive" label="Rating change" />);
    const bars = Array.from(container.querySelectorAll('rect'));
    const baseline = Number(container.querySelector('line')?.getAttribute('y1'));
    expect(Number(bars[0]?.getAttribute('y'))).toBeLessThan(baseline);
    expect(Number(bars[1]?.getAttribute('y'))).toBe(baseline);
    expect(Number(bars[1]?.getAttribute('height'))).toBeGreaterThan(0);
  });

  it('grows bars from a custom baseline', () => {
    const { container } = render(<SparkBars points={[5, 8]} tone="primary" label="Rating" baseline={4} />);
    const bars = Array.from(container.querySelectorAll('rect'));
    const baseline = Number(container.querySelector('line')?.getAttribute('y1'));
    expect(Number(bars[0]?.getAttribute('y'))).toBeLessThan(baseline);
    expect(Number(bars[1]?.getAttribute('y'))).toBeLessThan(baseline);
  });

  it('treats a non-finite point as zero', () => {
    const { container } = render(<SparkBars points={[Number.NaN, 4]} tone="primary" label="Contests" />);
    expect(container.querySelectorAll('rect')).toHaveLength(2);
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('min 0');
  });

  it('buckets a long series so the columns stay readable', () => {
    const points = Array.from({ length: 310 }, (_, index) => index);
    const { container } = render(<SparkBars points={points} tone="primary" label="Contests" />);
    expect(container.querySelectorAll('rect')).toHaveLength(60);
  });

  it('reports the true series length after bucketing', () => {
    const points = Array.from({ length: 310 }, (_, index) => index);
    render(<SparkBars points={points} tone="primary" label="Contests" />);
    const summary = screen.getByRole('img').getAttribute('aria-label') ?? '';
    expect(summary).toContain('310 points');
    expect(summary).toContain('first 0');
    expect(summary).toContain('last 309');
  });
});
