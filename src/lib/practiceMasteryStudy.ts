import { FOUNDATION_TRACKS } from '@/lib/practiceStudy/foundations';
import { ARRAY_TRACKS } from '@/lib/practiceStudy/arrays';
import { STRATEGY_TRACKS } from '@/lib/practiceStudy/strategies';
import { GRAPH_TRACKS } from '@/lib/practiceStudy/graphs';
import { OPTIMIZATION_TRACKS } from '@/lib/practiceStudy/optimization';
import { DEEP_FOUNDATIONS } from '@/lib/practiceStudy/deepFoundations';
import { DEEP_STRATEGIES } from '@/lib/practiceStudy/deepStrategies';
import { DEEP_GRAPHS } from '@/lib/practiceStudy/deepGraphs';
import { DEEP_OPTIMIZATION } from '@/lib/practiceStudy/deepOptimization';

export const MASTERY_STUDY = {
  ...FOUNDATION_TRACKS, ...ARRAY_TRACKS, ...STRATEGY_TRACKS, ...GRAPH_TRACKS, ...OPTIMIZATION_TRACKS,
};

export const DEEP_STUDY = {
  ...DEEP_FOUNDATIONS, ...DEEP_STRATEGIES, ...DEEP_GRAPHS, ...DEEP_OPTIMIZATION,
};
