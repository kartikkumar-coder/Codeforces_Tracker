import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StreakStrip } from '@/shared/components/stats/StreakStrip';
import { CareerTimeline } from '@/shared/components/stats/CareerTimeline';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';

describe('StreakStrip', () => {
  it('renders one cell per window day and reports the active-day count', () => {
    const { container } = render(
      <StreakStrip
        days={[
          { date: '2024-01-01', count: 3 },
          { date: '2024-01-02', count: 0 },
          { date: '2024-01-03', count: 1 },
          { date: '2024-01-04', count: 2 },
        ]}
        windowDays={4}
      />
    );

    expect(container.querySelectorAll('[data-streak-cell]')).toHaveLength(4);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('3 active days in the last 4 days');
  });

  it('pads the front of the strip when fewer days are supplied', () => {
    const { container } = render(
      <StreakStrip
        days={[
          { date: '2024-03-01', count: 2 },
          { date: '2024-03-02', count: 3 },
        ]}
        windowDays={4}
      />
    );

    const cells = container.querySelectorAll('[data-streak-cell]');
    expect(cells).toHaveLength(4);
    expect(cells[0]?.getAttribute('data-streak-cell')).toBe('');
    expect(cells[1]?.getAttribute('data-streak-cell')).toBe('');
    expect(cells[2]?.getAttribute('data-streak-cell')).toBe('2024-03-01');
    expect(cells[3]?.getAttribute('data-streak-cell')).toBe('2024-03-02');
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('2 active days in the last 4 days');
  });

  it('describes every cell with its date and count', () => {
    const { container } = render(<StreakStrip days={[{ date: '2024-05-06', count: 4 }]} />);

    const cell = container.querySelector('[data-streak-cell="2024-05-06"]');
    expect(cell?.getAttribute('title')).toContain('2024-05-06');
    expect(cell?.getAttribute('title')).toContain('4');
  });
});

describe('CareerTimeline', () => {
  it('renders one bar per year in range and marks a zero year with a visible stub', () => {
    const { container } = render(
      <CareerTimeline
        startYear={2019}
        endYear={2021}
        contestsByYear={[
          { year: 2019, count: 4 },
          { year: 2020, count: 0 },
          { year: 2021, count: 2 },
        ]}
      />
    );

    expect(container.querySelectorAll('[data-timeline-year]')).toHaveLength(3);

    const stub = container.querySelector('[data-timeline-year="2020"]');
    expect(stub?.getAttribute('data-timeline-stub')).toBe('true');
    expect(Number(stub?.getAttribute('height'))).toBeGreaterThan(0);
  });

  it('shows an empty state when every count is zero', () => {
    const { container } = render(
      <CareerTimeline
        startYear={2020}
        endYear={2022}
        contestsByYear={[
          { year: 2020, count: 0 },
          { year: 2021, count: 0 },
          { year: 2022, count: 0 },
        ]}
      />
    );

    expect(screen.getByText('No rated contests yet.')).toBeTruthy();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('names the total contest count', () => {
    render(
      <CareerTimeline
        startYear={2010}
        endYear={2012}
        contestsByYear={[
          { year: 2010, count: 6 },
          { year: 2011, count: 8 },
          { year: 2012, count: 4 },
        ]}
      />
    );

    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('18 rated contests since 2010');
  });
});

describe('SectionHeading', () => {
  it('labels its section with the heading id', () => {
    const { container } = render(<SectionHeading id="contests-title" title="Contests" />);

    const heading = screen.getByRole('heading', { level: 2 });
    expect(heading.id).toBe('contests-title');
    expect(container.querySelector('section')?.getAttribute('aria-labelledby')).toBe('contests-title');
  });

  it('renders the title and the description when provided', () => {
    render(
      <SectionHeading
        id="activity-title"
        title="Recent contests"
        description="Your last 20 rated rounds."
      />
    );

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Recent contests');
    expect(screen.getByText('Your last 20 rated rounds.')).toBeTruthy();
  });

  it('renders the action node', () => {
    render(
      <SectionHeading
        id="activity-title"
        title="Recent contests"
        action={<button type="button">Open contests</button>}
      />
    );

    expect(screen.getByRole('button', { name: 'Open contests' })).toBeTruthy();
  });
});
