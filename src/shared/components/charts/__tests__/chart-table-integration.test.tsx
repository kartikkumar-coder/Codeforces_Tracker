import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DonutChart } from '@/shared/components/charts/DonutChart';
import { HorizontalBarChart } from '@/shared/components/charts/HorizontalBarChart';
import { RatingChart } from '@/shared/components/charts/RatingChart';
import { RatingDistributionChart } from '@/shared/components/charts/RatingDistributionChart';
import { TagStrengthChart } from '@/shared/components/charts/TagStrengthChart';

vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  return { ...actual, ResponsiveContainer: ({ children }: { children: ReactNode }) =>
    isValidElement(children) ? cloneElement(children as ReactElement<{ width: number; height: number }>, { width: 800, height: 300 }) : children };
});

const cases = [
  { chart: <DonutChart title="Verdicts" data={[{ name: 'Accepted', value: 3, color: 'green' }, { name: 'Wrong', value: 1, color: 'red' }]} />,
    title: 'Verdicts', cells: ['Accepted', '3', '75.0%'] },
  { chart: <HorizontalBarChart title="Languages" valueLabel="Submissions" data={[{ label: 'C++', value: 4, secondary: { label: 'Accepted', value: '2' } }]} />,
    title: 'Languages', cells: ['C++', '4', 'Accepted: 2'] },
  { chart: <RatingChart title="Ratings" data={[{ label: 'Round', rating: 1500, change: 0, changeSource: 'unknown' }]} />,
    title: 'Ratings', cells: ['Round', 'Unknown', '1,500', 'Unknown'] },
  { chart: <RatingDistributionChart title="Difficulty" data={{ 1200: 3, 1400: 1 }} />,
    title: 'Difficulty', cells: ['1,200', '3', '75.0%'] },
  { chart: <TagStrengthChart title="Tags" data={[{ tag: 'math', solved: 3, attempted: 4, solveRate: 75 }]} />,
    title: 'Tags', cells: ['math', '3', '4', '75.0%'] },
];

describe('chart table alternatives', () => {
  it.each(cases)('exposes the plotted values for $title', ({ chart, title, cells }) => {
    const { container } = render(chart);
    const details = container.querySelector('details')!;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    const table = screen.getByRole('table', { name: `${title} data` });
    const firstRow = within(table).getAllByRole('row')[1];
    expect([...within(firstRow).getAllByRole('rowheader'), ...within(firstRow).getAllByRole('cell')].map((cell) => cell.textContent)).toEqual(cells);
  });
});
