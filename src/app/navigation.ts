import { MASTERY_LEVELS, type MasteryLevel } from '@/features/practice/model/mastery';
import { parsePracticeSelection, practiceSelectionFromLocation } from '@/features/practice/model/topicRequest';
import { isPracticeTopicId } from '@/features/practice/model/topicIds';

export type Page = 'overview' | 'solving' | 'consistency' | 'practice' | 'problems' | 'solve' | 'contests' | 'heatmap' | 'friends' | 'settings' | 'search' | 'pricing' | 'privacy' | 'support';

export interface SolveTarget {
  contestId: number;
  index: string;
  topicId?: string;
  level?: MasteryLevel;
  returnTo?: 'home' | 'plan' | 'review' | 'queue' | 'problems';
}

/** Keep the source selection separate from the problem's own topic and level. */
export function solveHistoryState(target: SolveTarget, pathname: string, search: string, previousState?: unknown) {
  const previous = previousState && typeof previousState === 'object' && 'page' in previousState
    && previousState.page === 'solve' && 'practiceSelection' in previousState
    ? parsePracticeSelection(previousState.practiceSelection) : null;
  const selection = practiceSelectionFromLocation(pathname, search) ?? previous;
  const explorer = target.returnTo === 'problems' && previousState && typeof previousState === 'object'
    && 'page' in previousState && previousState.page === 'problems' && 'problemExplorer' in previousState
    ? previousState.problemExplorer : undefined;
  return { page: 'solve' as const, ...target, ...(selection ? { practiceSelection: selection } : {}),
    ...(explorer === undefined ? {} : { problemExplorer: explorer }) };
}

export function practiceReturnPath(target: SolveTarget, state: unknown): string {
  if (target.returnTo === 'problems') return '/problems';
  const selection = state && typeof state === 'object' && 'page' in state && state.page === 'solve'
    && 'practiceSelection' in state ? parsePracticeSelection(state.practiceSelection) : null;
  const search = new URLSearchParams();
  if (selection) {
    search.set('topic', selection.topicId);
    if (selection.level) search.set('level', selection.level);
  } else if (!target.returnTo) {
    // A direct solver link has no source history. Use its own validated topic as a fallback.
    const fallback = parsePracticeSelection({ topicId: target.topicId, level: target.level });
    if (fallback) {
      search.set('topic', fallback.topicId);
      if (fallback.level) search.set('level', fallback.level);
    }
  }
  const sections = { home: 'practice-home-title', plan: 'daily-training-title',
    review: 'return-practice-title', queue: 'review-queue-title' };
  const section = target.returnTo ? sections[target.returnTo] : search.size ? 'practice-topic-problems' : null;
  return `/practice${search.size ? '?' + search : ''}${section ? '#' + section : ''}`;
}

/** Restore the explorer only from the current solver history entry. */
export function problemsReturnState(target: SolveTarget, state: unknown) {
  const saved = state && typeof state === 'object' && 'page' in state && state.page === 'solve'
    && 'problemExplorer' in state && state.problemExplorer && typeof state.problemExplorer === 'object'
    ? state.problemExplorer : {};
  return { page: 'problems' as const, problemExplorer: { ...saved, selectedProblemId: `${target.contestId}-${target.index}` } };
}

function validSolveReturn(value: unknown): value is NonNullable<SolveTarget['returnTo']> {
  return value === 'home' || value === 'plan' || value === 'review' || value === 'queue' || value === 'problems';
}

function validTopicId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(value);
}

export function isSolveLevel(value: unknown): value is MasteryLevel {
  return MASTERY_LEVELS.some(level => level.id === value);
}

export const PAGE_PATHS: Readonly<Record<Page, string>> = {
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

/** Check the route before using the search page as the fallback. */
export function isKnownAppPath(pathname: string): boolean {
  const normalized = pathname !== '/' ? pathname.replace(/\/+$/, '') : '/';
  return !!parseSolveTarget(normalized) || Object.prototype.hasOwnProperty.call(PATH_PAGES, normalized);
}

export function isPage(value: string): value is Page {
  return Object.prototype.hasOwnProperty.call(PAGE_PATHS, value);
}

export function requestNavigation(page: Page): void {
  window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: page }));
}

/** Open a lesson without changing the learner's selected difficulty target. */
export function requestPracticeTopic(topicId: string, level?: MasteryLevel): void {
  if (isPracticeTopicId(topicId)) {
    window.dispatchEvent(new CustomEvent('cf-tracker:practice-topic', {
      detail: level && isSolveLevel(level) ? { topicId, level } : topicId,
    }));
  }
}

export function requestSolveNavigation(contestId: number, index: string, topicId?: string, returnTo?: SolveTarget['returnTo'], level?: MasteryLevel): void {
  const detail: SolveTarget = { contestId, index, ...(validTopicId(topicId) ? { topicId } : {}),
    ...(validSolveReturn(returnTo) ? { returnTo } : {}), ...(validTopicId(topicId) && isSolveLevel(level) ? { level } : {}) };
  window.dispatchEvent(new CustomEvent('cf-tracker:solve', { detail }));
}
