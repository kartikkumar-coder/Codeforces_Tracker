import { useState } from 'react';
import { requestPracticeTopic } from '@/app/navigation';
import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';
import { MIN_TAG_STUDY_SAMPLE, tagStudySuggestions, type TagResult } from '@/features/analytics/model/tagStudySuggestions';

/** Keep the suggested tag separate from the learner's choice of lesson. */
export function TagStudySuggestion({ tags }: { tags: readonly TagResult[] }) {
  const suggestions = tagStudySuggestions(tags).filter(item => PRACTICE_TOPICS.some(topic => topic.tags.includes(item.tag)));
  const [selectedTag, setSelectedTag] = useState('');
  const [choice, setChoice] = useState<{ tag: string; topicId: string } | null>(null);
  const suggestion = suggestions.find(item => item.tag === selectedTag) ?? suggestions[0];
  const related = suggestion && PRACTICE_TOPICS.find(topic => topic.tags.includes(suggestion.tag));
  const topic = choice?.tag === suggestion?.tag ? PRACTICE_TOPICS.find(item => item.id === choice?.topicId) ?? related : related;

  return <section aria-label="Suggested study" className="mt-4 space-y-3 rounded-xl border border-[rgb(var(--card-border))] p-4">
    <h3 className="font-semibold">Suggested study</h3>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">A prompt appears when at least {MIN_TAG_STUDY_SAMPLE} distinct attempted problems support a solve rate below 50%. Tags can overlap, and this is not a measure of ability.</p>
    {suggestion && topic ? <>
      <label className="block text-sm">Tag to review
        <select className="input-field mt-1 block w-full" value={suggestion.tag} onChange={event => {
          setSelectedTag(event.target.value);
          setChoice(null);
        }}>{suggestions.map(item => <option key={item.tag} value={item.tag}>{item.tag} · {item.solved}/{item.attempted} solved</option>)}</select>
      </label>
      <p className="text-sm">{suggestion.solved} of {suggestion.attempted} distinct problems solved ({suggestion.solveRate.toFixed(1)}%).</p>
      <label className="block text-sm">Lesson topic
        <select className="input-field mt-1 block w-full" value={topic.id} onChange={event => setChoice({ tag: suggestion.tag, topicId: event.target.value })}>
          {PRACTICE_TOPICS.map(item => <option key={item.id} value={item.id}>{item.title}{item.id === related?.id ? ' (related to tag)' : ''}</option>)}
        </select>
      </label>
      <a className="inline-flex min-h-11 items-center text-[rgb(var(--primary-text))] underline"
        href={'/practice?topic=' + encodeURIComponent(topic.id)} onClick={event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          requestPracticeTopic(topic.id);
        }}>Open {topic.title} lesson</a>
      <p className="text-xs text-[rgb(var(--muted-foreground))]">Your saved Practice difficulty stays unchanged.</p>
    </> : <p className="text-sm">No lesson suggestion has enough matching evidence yet. You can still browse Practice.</p>}
    {!suggestion && <a className="inline-flex min-h-11 items-center underline" href="/practice">Browse Practice</a>}
  </section>;
}
