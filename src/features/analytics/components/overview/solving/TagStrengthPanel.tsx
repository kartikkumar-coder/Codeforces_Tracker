import { TagStrengthChart } from '@/shared/components/charts/TagStrengthChart';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Card } from '@/shared/components/ui/Card';
import { TagStudySuggestion } from '@/features/analytics/components/overview/solving/TagStudySuggestion';

export interface TagStrengthPanelProps {
  readonly tags: readonly { tag: string; solved: number; attempted: number; solveRate: number }[];
  readonly overallSolveRate?: number;
}

export function TagStrengthPanel({ tags, overallSolveRate }: TagStrengthPanelProps) {
  const orderedTags = [...tags].sort((a, b) => a.solveRate - b.solveRate || b.attempted - a.attempted || a.tag.localeCompare(b.tag));
  return (
    <section>
      <SectionHeading
        id="solving-tag-strength"
        title="Tag strength"
        description="Each point is a tag: further right means a higher solve rate, higher means more problems solved, and larger means more attempted. The chart shows the 12 tags with the most solves."
      />

      <Card variant="bordered" padding="lg" className="mt-6">
        <TagStrengthChart
          chartId="solving-tag-strength"
          title="Tag strength"
          description="Solve rate against problems solved, sized by problems attempted."
          data={tags.slice(0, 12)}
          {...(overallSolveRate !== undefined ? { overallSolveRate } : {})}
          height={320}
        />
      </Card>
      <TagStudySuggestion tags={tags} />
      {orderedTags.length > 0 && <details className="mt-4 rounded-xl border border-[rgb(var(--card-border))] p-4">
        <summary className="cursor-pointer font-semibold">All tag results</summary>
        <p className="mt-2 text-sm text-[rgb(var(--muted-foreground))]">
          Rates use distinct attempted problems. Small samples and overlapping tags can be misleading.
        </p>
        <ul className="mt-3 space-y-2">
          {orderedTags.map(tag => <li key={tag.tag} className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgb(var(--card-border))] py-2 text-sm">
              <span><strong>{tag.tag}</strong> · {tag.solved} of {tag.attempted} solved ({tag.solveRate.toFixed(1)}%)</span>
            </li>)}
        </ul>
      </details>}
    </section>
  );
}
