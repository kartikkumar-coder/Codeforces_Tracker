import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Progress, CircularProgress } from '@/shared/components/ui/Progress';
import { SkeletonChart } from '@/shared/components/ui/Skeleton';

describe('Progress', () => {
  it('never renders NaN when the maximum is zero', () => {
    render(<Progress value={10} max={0} />);
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(document.body.innerHTML).not.toContain('NaN');
    const fill = document.querySelector<HTMLElement>('div[style*="width"]');
    expect(fill?.style.width).toBe('0%');
  });

  it('exposes a valid maximum when the maximum is zero', () => {
    render(<Progress value={10} max={0} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuemax')).toBe('1');
  });

  it('reports the clamped value', () => {
    render(<Progress value={150} max={100} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
  });

  it('applies the striped utility', () => {
    const { container } = render(<Progress value={50} max={100} stripes />);
    expect(container.querySelector('.progress-stripes')).not.toBeNull();
  });
});

describe('CircularProgress', () => {
  it('gives every instance its own gradient id', () => {
    render(
      <>
        <CircularProgress value={50} max={100} variant="gradient" />
        <CircularProgress value={25} max={100} variant="gradient" />
      </>
    );
    const gradientIds = Array.from(document.querySelectorAll('linearGradient')).map((node) => node.id);
    expect(gradientIds).toHaveLength(2);
    expect(gradientIds[0]).not.toBe(gradientIds[1]);

    const allIds = Array.from(document.querySelectorAll('[id]')).map((node) => node.id);
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it('is an accessible progressbar', () => {
    render(<CircularProgress value={25} max={50} />);
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('25');
    expect(bar.getAttribute('aria-valuemax')).toBe('50');
  });
});

describe('SkeletonChart', () => {
  it('announces that it is loading', () => {
    render(<SkeletonChart />);
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
  });
});
