export type Page = 'overview' | 'solving' | 'consistency' | 'problems' | 'contests' | 'heatmap' | 'friends' | 'settings' | 'search';

const PAGE_PATHS: Record<Page, string> = {
  overview: '/overview',
  solving: '/solving',
  consistency: '/consistency',
  problems: '/problems',
  contests: '/contests',
  heatmap: '/heatmap',
  friends: '/friends',
  settings: '/settings',
  search: '/',
};

const PATH_PAGES: Record<string, Page> = {
  '/overview': 'overview',
  '/solving': 'solving',
  '/consistency': 'consistency',
  '/problems': 'problems',
  '/contests': 'contests',
  '/heatmap': 'heatmap',
  '/friends': 'friends',
  '/settings': 'settings',
  '/': 'search',
};

export function pageToPath(page: Page): string {
  return PAGE_PATHS[page];
}

export function pathToPage(pathname: string): Page {
  const normalizedPath = pathname !== '/' ? pathname.replace(/\/+$/, '') : '/';
  return PATH_PAGES[normalizedPath] ?? 'search';
}

export function isPage(value: string): value is Page {
  return Object.prototype.hasOwnProperty.call(PAGE_PATHS, value);
}

export function requestNavigation(page: Page): void {
  window.dispatchEvent(new CustomEvent('cf-tracker:navigate', { detail: page }));
}
