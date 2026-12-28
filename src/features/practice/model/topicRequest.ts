import { isPracticeTopicId } from '@/features/practice/model/topicIds';
import { MASTERY_LEVELS, type MasteryLevel } from '@/features/practice/model/mastery';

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

/** Keep a topic deep link accurate after an explicit choice without changing ordinary Practice URLs. */
export function updateTopicRequest(id: string | null, level?: MasteryLevel | null): void {
  if (window.location.pathname.replace(/\/+$/, '') !== '/practice') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('topic')) return;
  const previous = url.searchParams.get('topic');
  if (isPracticeTopicId(id)) {
    url.searchParams.set('topic', id);
    if (level && MASTERY_LEVELS.some(item => item.id === level)) url.searchParams.set('level', level);
    else if (level === null || previous !== id) url.searchParams.delete('level');
  } else {
    url.searchParams.delete('topic');
    url.searchParams.delete('level');
  }
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}
