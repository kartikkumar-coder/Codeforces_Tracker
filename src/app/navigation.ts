export type Page = 'overview' | 'solving' | 'consistency' | 'practice' | 'problems' | 'solve' | 'contests' | 'heatmap' | 'friends' | 'settings' | 'search' | 'pricing' | 'privacy' | 'support';

export interface SolveTarget {
  contestId: number;
  index: string;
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

export function solvePath(contestId: number, index: string): string {
  return `/solve/${contestId}/${encodeURIComponent(index)}`;
}

export function parseSolveTarget(pathname: string): SolveTarget | null {
  const match = pathname.match(/^\/solve\/(\d+)\/([A-Z][0-9]{0,2})\/?$/);
  if (!match) return null;
  const contestId = Number(match[1]);
  if (!Number.isSafeInteger(contestId) || contestId <= 0) return null;
  return { contestId, index: match[2] };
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

export function requestSolveNavigation(contestId: number, index: string): void {
  window.dispatchEvent(new CustomEvent('cf-tracker:solve', { detail: { contestId, index } satisfies SolveTarget }));
}
