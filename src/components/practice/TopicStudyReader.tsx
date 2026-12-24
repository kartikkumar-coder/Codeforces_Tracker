import { DEEP_STUDY, MASTERY_STUDY } from '@/lib/practiceMasteryStudy';
import { MASTERY_LEVELS, type MasteryLevel } from '@/lib/practiceMastery';

interface TopicStudyReaderProps {
  topicId: string;
  level: MasteryLevel;
  studied: boolean;
  onStudied: () => void;
  onPractice: () => void;
}

export default function TopicStudyReader({ topicId, level, studied, onStudied, onPractice }: TopicStudyReaderProps) {
  const chapter = MASTERY_STUDY[topicId]?.[level];
  const deepDives = level === 'advanced' ? DEEP_STUDY[topicId] : [];
  if (!chapter) return <p role="status">Study material is unavailable for this topic.</p>;

  return (
    <article className="space-y-5 text-sm leading-6 text-[rgb(var(--foreground))]">
      <div>
        <h5 className="text-xs font-semibold text-[rgb(var(--muted-foreground))]">
          {MASTERY_LEVELS.find(item => item.id === level)?.label} study material
        </h5>
        <h6 className="mt-1 text-xl font-semibold leading-7">{chapter.title}</h6>
      </div>
      <div className="max-w-3xl space-y-2">
        {chapter.theory.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <section>
        <h6 className="font-semibold">Algorithm steps</h6>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          {chapter.steps.map(step => <li key={step}>{step}</li>)}
        </ol>
      </section>
      <section className="rounded-lg border border-[rgb(var(--card-border))] p-4">
        <h6 className="font-semibold">Worked example</h6>
        <p className="mt-1">{chapter.example[0]}</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5 text-[rgb(var(--muted-foreground))]">
          {chapter.example.slice(1).map(step => <li key={step}>{step}</li>)}
        </ol>
      </section>
      {chapter.code && <section>
        <h6 className="font-semibold">Implementation outline</h6>
        <p className="text-[rgb(var(--muted-foreground))]">Language-neutral pseudocode</p>
        <pre tabIndex={0} aria-label="Implementation pseudocode"
          className="mt-2 overflow-x-auto rounded-lg bg-[rgb(var(--background))] p-3 text-xs leading-5 focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
          <code>{chapter.code}</code>
        </pre>
      </section>}
      <section>
        <h6 className="font-semibold">Complexity</h6>
        <p className="mt-1">{chapter.complexity}</p>
      </section>
      <section>
        <h6 className="font-semibold">Common mistakes</h6>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {chapter.pitfalls.map(pitfall => <li key={pitfall}>{pitfall}</li>)}
        </ul>
      </section>
      {deepDives && deepDives.length > 0 && <section className="space-y-4 border-t border-[rgb(var(--card-border))] pt-4">
        <h6 className="text-base font-semibold">Advanced study</h6>
        {deepDives.map(dive => <div key={dive.title} className="space-y-2">
          <p className="font-semibold">{dive.title}</p>
          <div className="max-w-3xl space-y-2">
            {dive.theory.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <p className="font-medium">Worked example</p>
          <ol className="list-decimal space-y-1 pl-5 text-[rgb(var(--muted-foreground))]">
            {dive.example.map(step => <li key={step}>{step}</li>)}
          </ol>
          <p className="text-[rgb(var(--muted-foreground))]">{dive.takeaway}</p>
        </div>)}
      </section>}
      <section className="border-t border-[rgb(var(--card-border))] pt-4">
        <h6 className="font-semibold">Apply this chapter</h6>
        <p className="mt-1">{chapter.practice}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" onClick={onPractice}
            className="min-h-11 rounded-lg px-2 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
            Practice this level
          </button>
          <button type="button" onClick={onStudied} aria-pressed={studied}
            className="min-h-11 rounded-lg px-2 font-medium text-[rgb(var(--primary))] underline focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]">
            {studied ? 'Studied · undo' : 'Mark this study material complete'}
          </button>
        </div>
      </section>
    </article>
  );
}
