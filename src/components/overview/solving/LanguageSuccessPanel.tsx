import { HorizontalBarChart } from '@/components/charts/HorizontalBarChart';
import { SectionHeading } from '@/components/stats/SectionHeading';
import { Card } from '@/components/ui/Card';
import { getLanguageColor } from '@/lib/palette';

const ACCEPTED_COLOR = 'rgb(var(--success))';
const LANGUAGE_LIMIT = 10;

export interface LanguageSuccessPanelProps {
  readonly languages: readonly {
    language: string;
    count: number;
    accepted: number;
    successRate: number;
  }[];
}

export function LanguageSuccessPanel({ languages }: LanguageSuccessPanelProps) {
  const bars = [...languages]
    .sort((a, b) => b.count - a.count)
    .slice(0, LANGUAGE_LIMIT)
    .map((entry) => ({
      label: entry.language,
      value: entry.count,
      color: getLanguageColor(entry.language),
      stacked: { value: entry.accepted, color: ACCEPTED_COLOR, label: 'Accepted' },
    }));

  return (
    <section>
      <SectionHeading
        id="solving-languages"
        title="Languages"
        description="Submissions per language; the filled segment is the accepted share."
      />

      <Card variant="bordered" padding="lg" className="mt-6">
        <HorizontalBarChart
          chartId="solving-languages"
          title="Submissions by programming language"
          description="Total submissions with the accepted portion filled in."
          data={bars}
          valueLabel="Submissions"
          height={320}
        />
      </Card>
    </section>
  );
}
