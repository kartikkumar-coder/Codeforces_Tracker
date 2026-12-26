import { FOUNDATION_TRACKS } from '@/features/practice/study/foundations';
import { ARRAY_TRACKS } from '@/features/practice/study/arrays';
import { STRATEGY_TRACKS } from '@/features/practice/study/strategies';
import { GRAPH_TRACKS } from '@/features/practice/study/graphs';
import { OPTIMIZATION_TRACKS } from '@/features/practice/study/optimization';
import { DEEP_FOUNDATIONS } from '@/features/practice/study/deepFoundations';
import { DEEP_STRATEGIES } from '@/features/practice/study/deepStrategies';
import { DEEP_GRAPHS } from '@/features/practice/study/deepGraphs';
import { DEEP_OPTIMIZATION } from '@/features/practice/study/deepOptimization';

export const MASTERY_STUDY = {
  ...FOUNDATION_TRACKS, ...ARRAY_TRACKS, ...STRATEGY_TRACKS, ...GRAPH_TRACKS, ...OPTIMIZATION_TRACKS,
};

export const DEEP_STUDY = {
  ...DEEP_FOUNDATIONS, ...DEEP_STRATEGIES, ...DEEP_GRAPHS, ...DEEP_OPTIMIZATION,
};
