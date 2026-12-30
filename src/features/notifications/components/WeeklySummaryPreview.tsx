import { useEffect, useRef, useState } from 'react';
import { cfApi } from '@/shared/api/api';
import { toApiError } from '@/shared/api/apiError';
import { weeklySummaryCounts, weeklySummaryText } from '@/features/notifications/weeklySummary';

/** Read public activity only after an explicit preview request. */
export function WeeklySummaryPreview({ handle }: { handle: string }) {
  const valid = /^[A-Za-z0-9_.-]{3,24}$/.test(handle);
  const request = useRef<AbortController | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);

  async function preview() {
    if (!valid || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError(null); setResult(null);
    try {
      const submissions = await cfApi.getUserSubmissions(handle, 1000, 1, false, controller.signal);
      if (request.current === controller) setResult(weeklySummaryText(weeklySummaryCounts(submissions, Date.now() / 1000)));
    } catch (err) {
      if (request.current === controller) setError(toApiError(err).message);
    } finally {
      if (request.current === controller) { request.current = null; setLoading(false); }
    }
  }

  return <div className="mt-3 space-y-2 rounded-xl border border-[rgb(var(--card-border))] p-4">
    <p className="font-semibold">Your weekly activity summary</p>
    <p className="text-sm text-[rgb(var(--muted-foreground))]">Load the entered handle’s public activity through Codeforces to preview the summary. This does not save preferences or send a notification.</p>
    <button type="button" disabled={!valid || loading} onClick={() => void preview()}
      className="min-h-11 text-[rgb(var(--primary))] underline disabled:opacity-50">{loading ? 'Loading preview…' : result ? 'Refresh preview' : 'Load activity preview'}</button>
    {!valid && <p>Enter a valid Codeforces handle above to load a preview.</p>}
    {result && <p role="status">{result}</p>}
    {result && <p className="text-sm text-[rgb(var(--muted-foreground))]">The preview can differ at delivery time. Accepted submissions without a known problem identity are excluded from the distinct count.</p>}
    {error && <p role="alert">{error} You can retry the preview.</p>}
    <a href="/practice#weekly-dashboard" target="_blank" rel="noopener noreferrer" className="inline-block text-[rgb(var(--primary))] underline">
      Open weekly dashboard <span className="text-sm">(opens in a new tab)</span>
    </a>
  </div>;
}
