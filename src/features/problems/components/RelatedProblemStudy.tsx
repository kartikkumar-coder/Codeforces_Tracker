import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { matchesTopic } from '@/features/practice/model/learning';
import { MASTERY_LEVELS, masteryBand, type MasteryLevel } from '@/features/practice/model/mastery';
import { requestPracticeTopic } from '@/app/navigation';
import type { CFProblem } from '@/shared/types';
import type { ProblemStudyChoice } from '@/features/problems/components/explorerHistory';

interface Props {
  problem: CFProblem;
  problemId: string;
  choice: ProblemStudyChoice | null;
  onChoice: (choice: ProblemStudyChoice) => void;
}

/** Offer a related lesson without changing the learner's saved difficulty preference. */
export function RelatedProblemStudy({ problem, problemId, choice, onChoice }: Props) {
  const topics = PRACTICE_TOPICS.filter(topic => matchesTopic(problem, topic));
  const preferred = topics.find(topic => topic.id !== 'implementation') ?? topics[0];
  if (!preferred) return <p className="mt-3 text-sm">No matching lesson is available for this problem. <a className="underline" href="/practice">Browse Practice</a></p>;
  const selected = choice?.problemId === problemId ? topics.find(topic => topic.id === choice.topicId) : undefined;
  const topic = selected ?? preferred;
  const suggestedLevel = (id: string) => {
    const item = topics.find(entry => entry.id === id) ?? topic;
    return typeof problem.rating === 'number' && Number.isFinite(problem.rating) ? masteryBand(item, problem.rating) : 'foundation';
  };
  const level = selected && choice ? choice.level : suggestedLevel(topic.id);
  const path = `/practice?topic=${encodeURIComponent(topic.id)}&level=${level}`;
  return <section aria-label="Related study" className="mt-4 space-y-3 rounded-lg border border-[rgb(var(--card-border))] p-3">
    <h3 className="font-semibold">Study a related technique</h3>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Suggestions use the problem’s tags or curated matches. Choose the technique that fits your approach. Your saved difficulty preference stays unchanged.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Related technique
        <select className="input-field mt-1 block w-full" value={topic.id} onChange={event => {
          const topicId = event.target.value;
          onChoice({ problemId, topicId, level: suggestedLevel(topicId) });
        }}>{topics.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
      </label>
      <label className="text-sm">Study level
        <select className="input-field mt-1 block w-full" value={level} onChange={event =>
          onChoice({ problemId, topicId: topic.id, level: event.target.value as MasteryLevel })}>
          {MASTERY_LEVELS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
    </div>
    <a href={path} className="inline-flex min-h-11 items-center font-medium text-[rgb(var(--primary))] underline"
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        requestPracticeTopic(topic.id, level);
      }}>Open {topic.title} study guide</a>
  </section>;
}
