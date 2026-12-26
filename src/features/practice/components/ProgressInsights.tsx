import { useMemo, useState } from 'react';
import { getInsightSuggestions, getProgressInsights, INSIGHT_DAYS, type HistoryQuality, type InsightDays } from '@/features/practice/model/progressInsights';
import { useInsightPreferences } from '@/features/practice/model/useInsightPreferences';
import type { PracticeTopic } from '@/features/practice/model/curriculum';
import type { MasteryLevel } from '@/features/practice/model/mastery';
import type { PracticeRecord } from '@/features/practice/model/learning';
import type { TrainingState } from '@/features/practice/model/trainingStore';
import type { CFSubmission } from '@/shared/types';

const control = 'min-h-11 rounded-lg border border-[rgb(var(--card-border))] bg-[rgb(var(--background))] px-3 text-sm text-[rgb(var(--foreground))] focus-visible:outline-2 focus-visible:outline-[rgb(var(--primary))]';
const action = control + ' font-medium text-[rgb(var(--primary))] disabled:opacity-60';
const percent = (rate: number | null) => rate === null ? '—' : Math.round(rate * 100) + '%';
const date = (time: number) => new Date(time).toLocaleDateString();

interface Props {
  storageKey: string; now: number; submissions: readonly CFSubmission[] | null; quality: HistoryQuality;
  records: readonly PracticeRecord[]; training: TrainingState; topic: PracticeTopic; level: MasteryLevel; baseline: number;
  onTarget: (target: number) => boolean; onFocus: (topicId: string) => void; onResetHistory: () => boolean;
}

export function ProgressInsightsPanel({ storageKey, now, submissions, quality, records, training, topic, level, baseline,
  onTarget, onFocus, onResetHistory }: Props) {
  const prefs = useInsightPreferences(storageKey);
  const [message, setMessage] = useState('');
  const result = useMemo(() => getProgressInsights({ days: prefs.days, now, submissions: submissions ?? [], records,
    cards: training.cards, reviewHistory: training.reviewHistory }), [prefs.days, now, submissions, records, training.cards, training.reviewHistory]);
  const { insights: i } = result;
  const suggestions = useMemo(() => getInsightSuggestions(result, quality, topic, baseline, level), [result, quality, topic, baseline, level]);
  const visible = suggestions.filter(s => !prefs.dismissed.includes(s.id) && !prefs.accepted.includes(s.id));
  const hiddenDismissed = suggestions.some(s => prefs.dismissed.includes(s.id));
  const judgedAvailable = quality !== 'loading' && quality !== 'unavailable';
  const accept = (suggestion: typeof suggestions[number]) => {
    if (!prefs.mark(suggestion.id, 'accepted')) return;
    if (suggestion.kind === 'target') {
      if (!onTarget(suggestion.target)) { prefs.unmark(suggestion.id); setMessage('The target could not be saved.'); return; }
      setMessage('Preferred problem rating updated. Started plans remain unchanged.');
    } else { onFocus(suggestion.topicId); setMessage('Opened the suggested topic.'); }
  };
  const reset = () => {
    if (training.reviewHistory && !window.confirm('Clear tracked review events? Scheduled cards will be kept.')) return;
    if (onResetHistory()) setMessage('Review tracking started from today.');
  };
  return <section aria-labelledby="progress-insights-title" className="space-y-4 rounded-2xl border border-[rgb(var(--card-border))] bg-[rgb(var(--card))] p-5 sm:p-7">
    <div><h3 id="progress-insights-title" className="font-display text-xl font-semibold">Progress insights</h3>
      <p className="text-sm text-[rgb(var(--muted-foreground))]">Review your evidence and choose whether to adjust your training.</p></div>
    {prefs.error && <div role="alert"><p>{prefs.error}</p><button className={action} type="button" onClick={prefs.reload}>Retry insight preferences</button></div>}
    <label className="block">Insight date range<select className={control + ' block w-full max-w-xs'} value={prefs.days}
      disabled={!!prefs.error} onChange={e => prefs.setDays(Number(e.target.value) as InsightDays)}>
      {INSIGHT_DAYS.map(days => <option key={days} value={days}>Last {days} days</option>)}
    </select></label>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">Rolling window {date(i.from)} to {date(i.to)}.</p>
    {quality !== 'complete' && <p role="status" className="text-sm">{quality === 'loading' ? 'Loading judged history.'
      : quality === 'unavailable' ? 'Judged history is unavailable.' : quality === 'stale' ? 'Judged history may be stale.' : 'Judged history is incomplete.'}
      {' '}Suggestions wait for complete, current history.</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl border border-[rgb(var(--card-border))] p-3"><h4 className="font-semibold">Judged results</h4>
        <p className="text-2xl tabular-nums">{judgedAvailable ? percent(i.rate) : '—'}</p>
        <p className="text-sm">{judgedAvailable ? `${i.accepted} of ${i.judged} distinct problems · ${i.submissions} final submissions` : 'No current sample'}</p></div>
      <div className="rounded-xl border border-[rgb(var(--card-border))] p-3"><h4 className="font-semibold">Topic coverage</h4>
        <p className="text-2xl tabular-nums">{judgedAvailable ? `${i.coveredTopics}/${i.topics.length}` : '—'}</p>
        <p className="text-sm">Topics with a judged problem in this window</p></div>
      <div className="rounded-xl border border-[rgb(var(--card-border))] p-3"><h4 className="font-semibold">Review completion</h4>
        <p className="text-2xl tabular-nums">{percent(i.reviews.rate)}</p>
        <p className="text-sm">{i.reviews.completedCycles} of {i.reviews.dueCycles} known due cycles</p></div>
    </div>
    <p className="text-sm">{i.reviews.completedInRange} review grades in this window · {i.reviews.dueNow} cards due now.</p>
    <p className="text-xs text-[rgb(var(--muted-foreground))]">{i.reviews.since === null ? 'Review history is not tracked yet. Earlier grades cannot be reconstructed.'
      : `Review tracking began ${date(i.reviews.since)}. Completion uses recorded due cycles and currently due cards. Deleted uncompleted cards are not included.`}</p>
    <button className={action} type="button" onClick={reset}>{training.reviewHistory ? 'Reset review history' : 'Start review tracking'}</button>
    <p className="text-sm">{i.selfReported} distinct self-reported problems, all time. These undated records are excluded from judged rates.</p>
    <details className="rounded-xl border border-[rgb(var(--card-border))] p-3"><summary className="cursor-pointer font-medium">Topic breakdown</summary>
      <p className="mt-2 text-xs text-[rgb(var(--muted-foreground))]">Problems can cover multiple topics. Each topic counts a problem once.</p>
      <ul className="mt-3 space-y-2">{i.topics.map(t => <li key={t.topic.id} className="flex flex-wrap justify-between gap-2 border-b border-[rgb(var(--card-border))] pb-2 text-sm">
        <span className="font-medium">{t.topic.title}</span><span>{judgedAvailable ? `${t.accepted}/${t.judged} judged accepted (${percent(t.rate)})` : 'Judged data unavailable'} · {t.selfReported} self-reported</span>
      </li>)}</ul>
    </details>
    <div className="space-y-3"><h4 className="font-semibold">Suggested adjustments</h4>
      {visible.length === 0 && <p className="text-sm">{quality === 'complete' ? 'No new adjustment is supported by the current evidence.' : 'No suggestions while judged history is incomplete.'}</p>}
      {visible.map(s => <div key={s.id} className="space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-3">
        <p>{s.kind === 'target' ? `Set preferred problem rating to ${s.target}` : `Study ${i.topics.find(t => t.topic.id === s.topicId)?.topic.title}`}</p>
        <p className="text-sm">{s.reason}</p>
        {s.kind === 'target' && <p className="text-xs text-[rgb(var(--muted-foreground))]">Accepting replaces the saved rating preference and turns off adaptive difficulty. Started plans stay unchanged.</p>}
        <div className="flex flex-wrap gap-2"><button className={action} type="button" disabled={!!prefs.error} onClick={() => accept(s)}>Accept suggestion</button>
          <button className={action} type="button" disabled={!!prefs.error} onClick={() => { if (prefs.mark(s.id, 'dismissed')) setMessage('Suggestion dismissed.'); }}>Dismiss suggestion</button></div>
      </div>)}
      {hiddenDismissed && <button className={action} type="button" onClick={() => { if (prefs.restoreDismissed()) setMessage('Dismissed suggestions restored.'); }}>Restore dismissed suggestions</button>}
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
