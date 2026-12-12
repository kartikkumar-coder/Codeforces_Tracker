import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Heatmap } from '@/components/heatmap/Heatmap';
import { HeatmapLegend } from '@/components/heatmap/HeatmapLegend';
import { ActivityStatCards } from '@/components/heatmap/ActivityStatCards';
import { computeActivityYearStats } from '@/components/heatmap/activityStats';
import { DonutChart, HorizontalBarChart } from '@/components/charts';
import { Skeleton, SkeletonCard, SkeletonChart, SkeletonStatCard } from '@/components/ui/Skeleton';
import type { CFSubmission } from '@/types';
import { getHourlyActivity, getLanguageStats, getLocalDayKey, getMonthlyActivity, getVerdictStats } from '@/lib/stats';
import { getLanguageColor, getVerdictColor, verdictLabel } from '@/lib/palette';

interface HeatmapPageProps {
  submissions: CFSubmission[] | null;
}

const FIRST_TRACKED_YEAR = 2010;

function getCurrentYear(): number {
  return new Date().getFullYear();
}

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-');
  return new Date(Number(year), Number(monthNumber) - 1).toLocaleDateString('en-US', {
    month: 'short',
    year: '2-digit',
  });
}

export function HeatmapPage({ submissions }: HeatmapPageProps) {
  const [currentYear, setCurrentYear] = useState(getCurrentYear);
  const maxYear = useMemo(() => getCurrentYear(), []);

  const yearlyData = useMemo(() => {
    if (!submissions) return {};
    const data: Record<string, number> = {};
    const yearPrefix = currentYear + '-';
    for (const submission of submissions) {
      const key = getLocalDayKey(submission.creationTimeSeconds);
      if (key.startsWith(yearPrefix)) {
        data[key] = (data[key] ?? 0) + 1;
      }
    }
    return data;
  }, [submissions, currentYear]);

  const monthlyData = useMemo(
    () => (submissions ? getMonthlyActivity(submissions) : []),
    [submissions]
  );
  const hourlyData = useMemo(
    () => (submissions ? getHourlyActivity(submissions) : []),
    [submissions]
  );
  const languageStats = useMemo(
    () => (submissions ? getLanguageStats(submissions) : []),
    [submissions]
  );
  const verdictStats = useMemo(
    () => (submissions ? getVerdictStats(submissions) : []),
    [submissions]
  );

  const monthlyForYear = useMemo(() => {
    const byMonth = new Map(monthlyData.map((month) => [month.month, month.count]));
    return Array.from({ length: 12 }, (_, index) => {
      const key = `${currentYear}-${String(index + 1).padStart(2, '0')}`;
      return { label: monthLabel(key), value: byMonth.get(key) ?? 0 };
    });
  }, [monthlyData, currentYear]);

  const yearStats = useMemo(() => computeActivityYearStats(yearlyData), [yearlyData]);

  if (!submissions) {
    return (
      <div className="space-y-6 animate-in stagger-1">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <Skeleton className="h-8 w-40" variant="rectangular" />
            <Skeleton className="h-4 w-60 mt-1" variant="rectangular" />
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-xl" variant="rectangular" />
            <Skeleton className="h-10 w-24 rounded-xl" variant="rectangular" />
            <Skeleton className="h-10 w-10 rounded-xl" variant="rectangular" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[...Array(5)].map((_, index) => (
            <SkeletonStatCard key={index} delay={index * 50} />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <SkeletonChart key="heatmap" height={300} delay={100} />
          <SkeletonCard key="overview" padding="lg" hasImage={false} hasHeader lines={6} delay={150} />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <SkeletonChart key="hourly" height={250} delay={200} />
          <SkeletonChart key="verdict" height={280} delay={250} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in stagger-1">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary-400 to-accent-400 bg-clip-text text-transparent">
            Activity
          </h1>
          <p className="text-[rgb(var(--muted-foreground))] mt-1">
            {submissions.length} total submissions • {yearStats.activeDays} active days in {currentYear}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            aria-label="Previous year"
            onClick={() => setCurrentYear((year) => Math.max(FIRST_TRACKED_YEAR, year - 1))}
            disabled={currentYear <= FIRST_TRACKED_YEAR}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </Button>

          <select
            value={currentYear}
            onChange={(event) => setCurrentYear(Number.parseInt(event.target.value, 10))}
            aria-label="Select year"
            className="input-field w-auto min-w-[100px] text-center font-mono text-lg font-bold bg-transparent"
          >
            {Array.from({ length: maxYear - FIRST_TRACKED_YEAR + 1 }, (_, index) => maxYear - index).map(
              (year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              )
            )}
          </select>

          <Button
            variant="outline"
            size="sm"
            aria-label="Next year"
            onClick={() => setCurrentYear((year) => Math.min(maxYear, year + 1))}
            disabled={currentYear >= maxYear}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </Button>
        </div>
      </div>

      <ActivityStatCards
        total={yearStats.total}
        activeDays={yearStats.activeDays}
        currentStreak={yearStats.currentStreak}
        maxStreak={yearStats.maxStreak}
        maxDay={yearStats.maxDay}
        avgPerDay={yearStats.avgPerDay}
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 min-w-0" padding="lg">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle subtitle="Days follow your local time zone.">Contribution Heatmap</CardTitle>
            <HeatmapLegend max={yearStats.maxDay} />
          </CardHeader>
          <CardContent>
            <div className="w-full">
              <Heatmap data={yearlyData} year={currentYear} cellSize={11} gap={2} />
            </div>
          </CardContent>
        </Card>

        <Card padding="lg">
          <CardHeader>
            <CardTitle>Monthly Activity</CardTitle>
          </CardHeader>
          <CardContent>
            <HorizontalBarChart
              chartId="monthly-activity"
              title="Submissions per month"
              orientation="vertical"
              order="input"
              data={monthlyForYear}
              valueLabel="Submissions"
              height={240}
              showPeak
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card padding="lg">
          <CardHeader>
            <CardTitle>Hourly Activity Pattern</CardTitle>
          </CardHeader>
          <CardContent>
            <HorizontalBarChart
              chartId="hourly-activity"
              title="Submissions per hour of the day"
              orientation="vertical"
              order="input"
              data={hourlyData.map((hour) => ({
                label: `${String(hour.hour).padStart(2, '0')}:00`,
                value: hour.count,
              }))}
              valueLabel="Submissions"
              height={280}
              showPeak
            />
          </CardContent>
        </Card>

        <Card padding="lg">
          <CardHeader>
            <CardTitle>Submission Verdicts</CardTitle>
          </CardHeader>
          <CardContent>
            <DonutChart
              chartId="submission-verdicts"
              title="Submission verdicts"
              data={verdictStats.map((verdict) => ({
                name: verdictLabel(verdict.verdict),
                value: verdict.count,
                color: getVerdictColor(verdict.verdict),
              }))}
              height={280}
            />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-3" padding="lg">
          <CardHeader>
            <CardTitle>Programming Languages</CardTitle>
          </CardHeader>
          <CardContent>
            <HorizontalBarChart
              chartId="programming-languages"
              title="Submissions by programming language"
              data={languageStats.slice(0, 10).map((language) => ({
                label: language.language,
                value: language.count,
                color: getLanguageColor(language.language),
                secondary: { label: 'accepted', value: language.accepted.toLocaleString() },
              }))}
              valueLabel="Submissions"
              height={300}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
