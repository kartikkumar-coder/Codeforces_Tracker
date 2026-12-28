export type ContestSeries = 'div1' | 'div2' | 'div3' | 'div4' | 'educational' | 'global';

/** Codeforces type identifies the scoring system, not the division. */
export function contestSeries(name: string): ReadonlySet<ContestSeries> {
  const series = new Set<ContestSeries>();
  for (const match of name.matchAll(/\bdiv(?:ision)?\.?\s*([1-4])\b/gi)) {
    series.add(('div' + match[1]) as ContestSeries);
  }
  if (/\beducational\b|\bedu\b/i.test(name)) series.add('educational');
  if (/\bglobal\b/i.test(name)) series.add('global');
  return series;
}
