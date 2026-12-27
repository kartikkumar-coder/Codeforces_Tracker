import { PRACTICE_TOPICS } from '@/features/practice/model/curriculum';

export function requestedTopic(pathname: string, search: string): string | null {
  if (pathname.replace(/\/+$/, '') !== '/practice') return null;
  const id = new URLSearchParams(search).get('topic');
  return id && PRACTICE_TOPICS.some(topic => topic.id === id) ? id : null;
}

/** Keep a topic deep link accurate after an explicit choice without changing ordinary Practice URLs. */
export function updateTopicRequest(id: string | null): void {
  if (window.location.pathname.replace(/\/+$/, '') !== '/practice') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('topic')) return;
  if (id && PRACTICE_TOPICS.some(topic => topic.id === id)) url.searchParams.set('topic', id);
  else url.searchParams.delete('topic');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}
