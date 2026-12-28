import { MASTERY_LEVELS, type MasteryLevel } from '@/features/practice/model/mastery';

export type Page = 'overview' | 'solving' | 'consistency' | 'practice' | 'problems' | 'solve' | 'contests' | 'heatmap' | 'friends' | 'settings' | 'search' | 'pricing' | 'privacy' | 'support';

export interface SolveTarget {
  contestId: number;
  index: string;
  topicId?: string;
  level?: MasteryLevel;
  returnTo?: 'home' | 'plan' | 'review' | 'queue';
}

function validSolveReturn(value: unknown): value is NonNullable<SolveTarget['returnTo']> {
  return value === 'home' || value === 'plan' || value === 'review' || value === 'queue';
}

function validTopicId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(value);
}

export function isSolveLevel(value: unknown): value is MasteryLevel {
  return MASTERY_LEVELS.some(level => level.id === value);
}

const PAGE_PATHS: Record<Page, string> = {
  overview: '/overview',
  solving: '/solving',
  consistency: '/consistency',
  practice: '/practice',
  problems: '/problems',
  solve: '/solve',
  contests: '/contests',
  heatmap: '/heatmap',
  friends: '/friends',
  settings: '/settings',
  search: '/',
  pricing: '/pricing',
  privacy: '/privacy',
  support: '/support',
};

const PATH_PAGES: Record<string, Page> = {
  '/overview': 'overview',
  '/solving': 'solving',
  '/consistency': 'consistency',
  '/practice': 'practice',
  '/problems': 'problems',
  '/solve': 'solve',
  '/contests': 'contests',
  '/heatmap': 'heatmap',
  '/friends': 'friends',
  '/settings': 'settings',
  '/': 'search',
  '/pricing': 'pricing',
  '/privacy': 'privacy',
  '/support': 'support',
};

export function pageToPath(page: Page): string {
  return PAGE_PATHS[page];
}

export function solvePath(contestId: number, index: string, topicId?: string, returnTo?: SolveTarget['returnTo'], level?: MasteryLevel): string {
  const path = `/solve/${contestId}/${encodeURIComponent(index)}`;
  const query = new URLSearchParams();
  if (validTopicId(topicId)) query.set('topic', topicId);
  if (validSolveReturn(returnTo)) query.set('from', returnTo);
  if (validTopicId(topicId) && isSolveLevel(level)) query.set('level', level);
  return query.size ? `${path}?${query}` : path;
}

export function parseSolveTarget(pathname: string, search = ''): SolveTarget | null {
  const match = pathname.match(/^\/solve\/(\d+)\/([A-Z][0-9]{0,2})\/?$/);
  if (!match) return null;
  const contestId = Number(match[1]);
  if (!Number.isSafeInteger(contestId) || contestId <= 0) return null;
  const query = new URLSearchParams(search);
  const topicId = query.get('topic');
  const returnTo = query.get('from');
  const level = query.get('level');
  return { contestId, index: match[2], ...(validTopicId(topicId) ? { topicId } : {}),
    ...(validSolveReturn(returnTo) ? { returnTo } : {}), ...(validTopicId(topicId) && isSolveLevel(level) ? { level } : {}) };
}

export function pathToPage(pathname: string): Page {
  const normalizedPath = pathname !== '/' ? pathname.replace(/\/+$/, '') : '/';
  if (parseSolveTarget(normalizedPath)) return 'solve';
  return PATH_PAGES[normalizedPath] ?? 'search';
}

export function isPage(value: string): value is Page {
  return Object.prototype.hasOwnProperty.call(PAGE_PATHS, value);
}

export function requestNavigation(page: Page): void {
  window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: page }));
}

export function requestSolveNavigation(contestId: number, index: string, topicId?: string, returnTo?: SolveTarget['returnTo'], level?: MasteryLevel): void {
  const detail: SolveTarget = { contestId, index, ...(validTopicId(topicId) ? { topicId } : {}),
    ...(validSolveReturn(returnTo) ? { returnTo } : {}), ...(validTopicId(topicId) && isSolveLevel(level) ? { level } : {}) };
  window.dispatchEvent(new CustomEvent('cf-tracker:solve', { detail }));
}
