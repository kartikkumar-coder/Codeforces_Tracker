import { isPracticeTopicId } from '@/features/practice/model/topicIds';
import { MASTERY_LEVELS, type MasteryLevel } from '@/features/practice/model/mastery';

export interface PracticeSelection {
  topicId: string;
  level?: MasteryLevel;
}

/** Only curated topics and known levels may be restored from browser history. */
export function parsePracticeSelection(value: unknown): PracticeSelection | null {
  if (!value || typeof value !== 'object') return null;
  const { topicId, level } = value as Record<string, unknown>;
  if (!isPracticeTopicId(topicId)) return null;
  if (level !== undefined && !MASTERY_LEVELS.some(item => item.id === level)) return null;
  return { topicId, ...(level === undefined ? {} : { level: level as MasteryLevel }) };
}

export function practiceSelectionFromLocation(pathname: string, search: string): PracticeSelection | null {
  const topicId = requestedTopic(pathname, search);
  const query = new URLSearchParams(search);
  if (!topicId || (query.has('level') && !requestedTopicLevel(pathname, search))) return null;
  return parsePracticeSelection({ topicId, level: requestedTopicLevel(pathname, search) ?? undefined });
}

export function requestedTopic(pathname: string, search: string): string | null {
  if (pathname.replace(/\/+$/, '') !== '/practice') return null;
  const id = new URLSearchParams(search).get('topic');
  return isPracticeTopicId(id) ? id : null;
}

/** A level is meaningful only alongside a recognized topic. */
export function requestedTopicLevel(pathname: string, search: string): MasteryLevel | null {
  if (!requestedTopic(pathname, search)) return null;
  const level = new URLSearchParams(search).get('level');
  return MASTERY_LEVELS.find(item => item.id === level)?.id ?? null;
}

/** Keep explicit learner choices in the URL, including on the ordinary Practice route. */
export function updateTopicRequest(id: string | null, level?: MasteryLevel | null): void {
  if (window.location.pathname.replace(/\/+$/, '') !== '/practice') return;
  const url = new URL(window.location.href);
  const previous = url.searchParams.get('topic');
  if (isPracticeTopicId(id)) {
    url.searchParams.set('topic', id);
    if (level && MASTERY_LEVELS.some(item => item.id === level)) url.searchParams.set('level', level);
    else if (level === null || previous !== id) url.searchParams.delete('level');
  } else {
    url.searchParams.delete('topic');
    url.searchParams.delete('level');
  }
  const next = url.pathname + url.search + url.hash;
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(window.history.state, '', next);
  }
}
