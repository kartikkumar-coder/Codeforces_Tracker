import { isPracticeTopicId, type PRACTICE_TOPIC_IDS } from './topicIds';

export type LandingPage = 'home' | 'practice' | 'topics' | 'other' | `topic:${typeof PRACTICE_TOPIC_IDS[number]}`;

export function isLandingPage(value: unknown): value is LandingPage {
  return value === 'home' || value === 'practice' || value === 'topics' || value === 'other'
    || (typeof value === 'string' && value.startsWith('topic:') && isPracticeTopicId(value.slice(6)));
}

/** Reduce document navigation to a fixed category. Never return a URL or query. */
export function landingPage(initialUrl: string, origin: string, referrer: string): LandingPage {
  try {
    const initial = new URL(initialUrl, origin);
    if (initial.origin !== origin) return 'other';
    let path = initial.pathname.replace(/\/$/, '') || '/';
    if (path === '/practice' && referrer) {
      const previous = new URL(referrer);
      if (previous.origin === origin && /^\/topics(?:\/[^/]+)?\/?$/.test(previous.pathname)) {
        path = previous.pathname.replace(/\/$/, '');
      }
    }
    if (path === '/') return 'home';
    if (path === '/practice') return 'practice';
    if (path === '/topics') return 'topics';
    const topic = /^\/topics\/([^/]+)$/.exec(path)?.[1];
    return isPracticeTopicId(topic) ? `topic:${topic}` : 'other';
  } catch { return 'other'; }
}

export function currentLandingPage(): LandingPage {
  const navigation = window.performance?.getEntriesByType?.('navigation')[0];
  return landingPage(navigation?.name || window.location.href, window.location.origin, document.referrer);
}
