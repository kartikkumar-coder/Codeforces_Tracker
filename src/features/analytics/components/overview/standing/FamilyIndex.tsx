import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Card } from '@/shared/components/ui/Card';
import { Button } from '@/shared/components/ui/Button';
import { requestNavigation, type Page } from '@/app/navigation';

const SOLVING_PAGE = 'solving' as Page;
const CONSISTENCY_PAGE = 'consistency' as Page;

export interface FamilyIndexProps {
  solveRate: number;
  currentStreak: number;
  maxStreak: number;
  ratedContests: number | null;
}

interface FamilyCardProps {
  eyebrow: string;
  headline: string;
  unit: string;
  baseline: string;
  actionLabel: string;
  target: Page;
}

function FamilyCard({ eyebrow, headline, unit, baseline, actionLabel, target }: FamilyCardProps) {
  return (
    <Card variant="bordered" padding="lg" className="flex h-full flex-col gap-3">
      <p className="text-sm text-[rgb(var(--muted-foreground))]">{eyebrow}</p>
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-3xl font-bold tabular-nums text-[rgb(var(--foreground))]">
          {headline}
        </span>
        <span className="text-sm text-[rgb(var(--muted-foreground))]">{unit}</span>
      </div>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">{baseline}</p>
      <Button
        variant="outline"
        size="sm"
        className="mt-auto self-start"
        onClick={() => requestNavigation(target)}
      >
        {actionLabel}
      </Button>
    </Card>
  );
}

export function FamilyIndex({
  solveRate,
  currentStreak,
  maxStreak,
  ratedContests,
}: FamilyIndexProps) {
  return (
    <section aria-labelledby="standing-family-index">
      <SectionHeading
        id="standing-family-index"
        title="Jump to"
        description="The other views of this profile, and the contest history behind the numbers."
      />
      <div className="mt-6">
        <div className="grid gap-4 md:grid-cols-3">
          <FamilyCard
            eyebrow="Problem solving"
            headline={`${solveRate.toFixed(1)}%`}
            unit="of attempted problems solved"
            baseline="Solved divided by attempted."
            actionLabel="Open Solving"
            target={SOLVING_PAGE}
          />
          <FamilyCard
            eyebrow="Consistency"
            headline={String(currentStreak)}
            unit="days"
            baseline={`Best streak ${maxStreak} days.`}
            actionLabel="Open Consistency"
            target={CONSISTENCY_PAGE}
          />
          <FamilyCard
            eyebrow="Rated contests"
            headline={ratedContests === null ? '—' : String(ratedContests)}
            unit="contests"
            baseline={ratedContests === null ? 'Rating history is not available yet.' : 'Rated contests on record.'}
            actionLabel="Open Contests"
            target="contests"
          />
        </div>
      </div>
    </section>
  );
}
