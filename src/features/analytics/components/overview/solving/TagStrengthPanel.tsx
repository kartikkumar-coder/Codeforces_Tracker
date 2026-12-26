import { TagStrengthChart } from '@/shared/components/charts/TagStrengthChart';
import { SectionHeading } from '@/shared/components/stats/SectionHeading';
import { Card } from '@/shared/components/ui/Card';

export interface TagStrengthPanelProps {
  readonly tags: readonly { tag: string; solved: number; attempted: number; solveRate: number }[];
  readonly overallSolveRate?: number;
}

export function TagStrengthPanel({ tags, overallSolveRate }: TagStrengthPanelProps) {
  return (
    <section>
      <SectionHeading
        id="solving-tag-strength"
        title="Tag strength"
        description="Each point is a tag: further right means a higher solve rate, higher means more problems solved, and larger means more attempted."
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
    </section>
  );
}
