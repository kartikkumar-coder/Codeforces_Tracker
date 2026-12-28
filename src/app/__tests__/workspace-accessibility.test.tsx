import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { mockPracticeCatalogFromProblems } from '@/testing/practiceCatalogFixture';
import { fireEvent, render, screen } from '@/testing/setup';
import { MetricTile } from '@/shared/components/stats/MetricTile';
import { Practice } from '@/features/practice/Practice';
import { ProblemsTable } from '@/features/problems/components/ProblemsTable';
import { cfApi } from '@/shared/api/api';
import { colorSchemes, workspaceColorVariables } from '@/shared/theme/colorSchemes';

function luminance(rgb: string): number {
  const channels = rgb.split(' ').map(Number).map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

describe('workspace accessibility', () => {
  it('provides focusable sort controls and announces the active direction', () => {
    const onSort = vi.fn();
    const { rerender } = render(<ProblemsTable rows={[]} onSort={onSort} sortConfig={{ key: 'rating', direction: 'asc' }} />);
    const rating = screen.getByRole('button', { name: 'Rating' });
    rating.focus();
    expect(rating).toHaveFocus();
    expect(screen.getByRole('columnheader', { name: 'Rating' })).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(rating);
    expect(onSort).toHaveBeenCalledWith('rating');
    rerender(<ProblemsTable rows={[]} onSort={onSort} sortConfig={{ key: 'rating', direction: 'desc' }} />);
    expect(screen.getByRole('columnheader', { name: 'Rating' })).toHaveAttribute('aria-sort', 'descending');
  });

  it('keeps link text readable on workspace surfaces in every appearance scheme', () => {
    for (const scheme of Object.values(colorSchemes)) {
      for (const theme of ['light', 'dark'] as const) {
        const colors = workspaceColorVariables(scheme, theme);
        const text = luminance(colors['--primary-text']);
        for (const surface of ['--background', '--card', '--secondary']) {
          const background = luminance(colors[surface]);
          const contrast = (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
          expect(contrast, `${scheme.name} ${theme} ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('exposes coherent metric values and a keyboard accessible practice target', async () => {
    mockPracticeCatalogFromProblems();
    vi.spyOn(cfApi, 'getContestCatalog').mockResolvedValue({ contests: [], stale: false });
    vi.spyOn(cfApi, 'getProblems').mockResolvedValue({
      problems: [{ contestId: 2001, index: 'A', name: 'Example', type: 'PROGRAMMING', rating: 3400, tags: ['math'] }],
      problemStatistics: [],
    });
    const { container } = render(<>
      <MetricTile spec={{ id: 'solved', label: 'Problems solved', value: 3068, unit: 'problems',
        baseline: 'of 3,175 attempted', encoding: 'meter',
        meter: { value: 3068, max: 3175, tone: 'success', label: 'Solved of attempted' } }} />
      <Practice accountId={null} handle="tourist" rating={3408} selectedTarget={null} onTargetChange={vi.fn()} submissions={[]} canLoadOlder={false} />
    </>);
    await screen.findByRole('heading', { name: 'Foundation study material' }, { timeout: 4000 });
    const disclosure = screen.getByText('Adjust problem difficulty');
    disclosure.focus();
    expect(disclosure).toHaveFocus();
    fireEvent.click(disclosure);
    const target = screen.getByLabelText('Preferred problem rating');
    expect(target).toBeEnabled();
    target.focus();
    expect(target).toHaveFocus();
    expect(screen.getByRole('progressbar', { name: 'Solved of attempted' })).toHaveAttribute('aria-valuenow', '3068');
    // JSDOM has no layout engine. Contrast is checked in the browser review.
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(results.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
    vi.restoreAllMocks();
  });
});
