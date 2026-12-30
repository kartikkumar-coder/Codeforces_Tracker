import type { PracticeTopic } from '@/features/practice/model/curriculum';

export const MASTERY_LEVELS = [
  { id: 'foundation', label: 'Foundation', total: 3, band: 0, inBand: 0, rank: 'Foundation' },
  { id: 'developing', label: 'Developing', total: 8, band: 1, inBand: 2, rank: 'Developing' },
  { id: 'proficient', label: 'Proficient', total: 12, band: 2, inBand: 2, rank: 'Proficient' },
  { id: 'advanced', label: 'Advanced', total: 15, band: 3, inBand: 2, rank: 'Mastered' },
] as const;

export type MasteryLevel = typeof MASTERY_LEVELS[number]['id'];
export type MasteryRank = 'Starting' | typeof MASTERY_LEVELS[number]['rank'];

/** Coverage labels avoid claiming independent mastery from self-reported practice. */
export function milestoneRankLabel(rank: MasteryRank): string {
  return rank === 'Mastered' ? 'Advanced' : rank;
}

// Narrow curated topics need their own boundaries to keep every level usable.
// Other topics use offsets from their curriculum minimum.
const RATING_BOUNDARIES: Readonly<Record<string, readonly [number, number, number]>> = {
  'prefix-sums': [1100, 1500, 1700],
  'segment-tree': [1900, 2100, 2400],
  backtracking: [1200, 1500, 1800],
};

export function masteryBoundaries(topic: PracticeTopic): readonly [number, number, number] {
  return RATING_BOUNDARIES[topic.id] ?? [topic.minimumRating + 200, topic.minimumRating + 400, topic.minimumRating + 700];
}

export function masteryBand(topic: PracticeTopic, rating: number): MasteryLevel {
  const [developing, proficient, advanced] = masteryBoundaries(topic);
  return rating >= advanced ? 'advanced' : rating >= proficient ? 'proficient' : rating >= developing ? 'developing' : 'foundation';
}

export function masteryRange(topic: PracticeTopic, level: MasteryLevel): string {
  const [a, b, c] = masteryBoundaries(topic);
  const ranges: Record<MasteryLevel, string> = {
    foundation: topic.minimumRating.toLocaleString() + '–' + (a - 1).toLocaleString(),
    developing: a.toLocaleString() + '–' + (b - 1).toLocaleString(),
    proficient: b.toLocaleString() + '–' + (c - 1).toLocaleString(),
    advanced: c.toLocaleString() + '+',
  };
  return ranges[level];
}

/** Inclusive rating bounds used by both local filtering and catalog requests. */
export function masteryRatingBounds(topic: PracticeTopic, level: MasteryLevel): readonly [number, number] {
  const [a, b, c] = masteryBoundaries(topic);
  const ranges: Record<MasteryLevel, readonly [number, number]> = {
    foundation: [topic.minimumRating, a - 1], developing: [a, b - 1],
    proficient: [b, c - 1], advanced: [c, Infinity],
  };
  return ranges[level];
}

export function masteryTarget(topic: PracticeTopic, level: MasteryLevel, target: number): number {
  const [low, high] = masteryRatingBounds(topic, level);
  const ceiling = Number.isFinite(high) ? Math.floor(high / 100) * 100 : high;
  return Math.max(low, Math.min(Number.isFinite(target) ? target : low, ceiling));
}

/** Ratings in the selected level, plus any current preference between 100-point steps. */
export function masteryRatingOptions(topic: PracticeTopic, level: MasteryLevel, current: number): number[] {
  const values = new Set<number>([masteryTarget(topic, level, current)]);
  for (let rating = 800; rating <= 3500; rating += 100) {
    if (rating >= topic.minimumRating && masteryBand(topic, rating) === level) values.add(rating);
  }
  return [...values].filter(Number.isFinite).sort((a, b) => a - b);
}

export interface TopicMastery {
  total: number;
  accepted: number;
  selfReported: number;
  bands: Record<MasteryLevel, number>;
  completedLevels: number;
  rank: MasteryRank;
  nextLevel: MasteryLevel;
  nextTotal: number;
  nextBandRemaining: number;
}

export function summarizeMastery(bands: Record<MasteryLevel, number>, accepted: number, selfReported: number): TopicMastery {
  const total = accepted + selfReported;
  const atOrAbove = [total, bands.developing + bands.proficient + bands.advanced,
    bands.proficient + bands.advanced, bands.advanced];
  let completedLevels = 0;
  for (const level of MASTERY_LEVELS) {
    if (total < level.total || atOrAbove[level.band] < level.inBand) break;
    completedLevels++;
  }
  const next = MASTERY_LEVELS[Math.min(completedLevels, MASTERY_LEVELS.length - 1)];
  return {
    total, accepted, selfReported, bands, completedLevels,
    rank: completedLevels === 0 ? 'Starting' : MASTERY_LEVELS[completedLevels - 1].rank,
    nextLevel: next.id, nextTotal: next.total,
    nextBandRemaining: completedLevels === MASTERY_LEVELS.length ? 0 : Math.max(0, next.inBand - atOrAbove[next.band]),
  };
}

export function emptyMasteryBands(): Record<MasteryLevel, number> {
  return { foundation: 0, developing: 0, proficient: 0, advanced: 0 };
}

export function studyKey(topicId: string, level: MasteryLevel): string {
  return topicId + ':' + level;
}
