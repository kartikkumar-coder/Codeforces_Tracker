import type { ProblemSortConfig } from '@/features/problems/components/types';
import { parsePracticeSelection } from '@/features/practice/model/topicRequest';
import type { MasteryLevel } from '@/features/practice/model/mastery';

export type ProblemStatusFilter = 'all' | 'solved' | 'unsolved';
export interface ProblemStudyChoice { problemId: string; topicId: string; level: MasteryLevel }
export interface ExplorerSnapshot {
  searchQuery: string;
  selectedRating: string;
  selectedVerdict: string;
  selectedStatus: ProblemStatusFilter;
  selectedTags: string[];
  sortConfig: ProblemSortConfig;
  preferredView: 'table' | 'cards' | null;
  selectedProblemId: string;
  studyChoice: ProblemStudyChoice | null;
  tablePage: number;
  cardLimit: number;
}

export const PROBLEM_CARD_BATCH = 30;
export const MAX_PROBLEM_CARDS = 10020;

const ratings = ['all', '800-1000', '1100-1300', '1400-1600', '1700-1900', '2000-2200', '2300-2500', '2600-2900', '3000-3500'];
const verdicts = ['all', 'OK', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'RUNTIME_ERROR', 'COMPILATION_ERROR'];
const sortKeys = ['name', 'rating', 'submissions', 'acRate'] as const;

/** Browser history is local to this tab, and may contain an older or invalid snapshot. */
export function readExplorerSnapshot(state: unknown): Partial<ExplorerSnapshot> {
  if (!state || typeof state !== 'object' || !('page' in state) || state.page !== 'problems'
    || !('problemExplorer' in state) || !state.problemExplorer || typeof state.problemExplorer !== 'object') return {};
  const data = state.problemExplorer as Record<string, unknown>;
  const sort = data.sortConfig && typeof data.sortConfig === 'object' ? data.sortConfig as Record<string, unknown> : {};
  const sortKey = sortKeys.find(key => key === sort.key);
  const choice = data.studyChoice && typeof data.studyChoice === 'object' ? data.studyChoice as Record<string, unknown> : {};
  const selection = parsePracticeSelection(choice);
  return {
    ...(typeof data.searchQuery === 'string' ? { searchQuery: data.searchQuery.slice(0, 200) } : {}),
    ...(typeof data.selectedRating === 'string' && ratings.includes(data.selectedRating) ? { selectedRating: data.selectedRating } : {}),
    ...(typeof data.selectedVerdict === 'string' && verdicts.includes(data.selectedVerdict) ? { selectedVerdict: data.selectedVerdict } : {}),
    ...(data.selectedStatus === 'all' || data.selectedStatus === 'solved' || data.selectedStatus === 'unsolved' ? { selectedStatus: data.selectedStatus } : {}),
    ...(Array.isArray(data.selectedTags) ? { selectedTags: [...new Set(data.selectedTags.filter((tag): tag is string =>
      typeof tag === 'string' && tag.length > 0 && tag.length <= 80).slice(0, 50))] } : {}),
    ...(sortKey && (sort.direction === 'asc' || sort.direction === 'desc') ? { sortConfig: { key: sortKey, direction: sort.direction } } : {}),
    ...(data.preferredView === 'table' || data.preferredView === 'cards' || data.preferredView === null ? { preferredView: data.preferredView } : {}),
    ...(typeof data.selectedProblemId === 'string' && data.selectedProblemId.length <= 200 ? { selectedProblemId: data.selectedProblemId } : {}),
    ...(typeof choice.problemId === 'string' && choice.problemId.length <= 200 && selection?.level
      ? { studyChoice: { problemId: choice.problemId, topicId: selection.topicId, level: selection.level } } : {}),
    ...(typeof data.tablePage === 'number' && Number.isSafeInteger(data.tablePage) && data.tablePage >= 0 && data.tablePage <= 100000
      ? { tablePage: data.tablePage } : {}),
    ...(typeof data.cardLimit === 'number' && Number.isSafeInteger(data.cardLimit) && data.cardLimit >= PROBLEM_CARD_BATCH
      && data.cardLimit <= MAX_PROBLEM_CARDS && data.cardLimit % PROBLEM_CARD_BATCH === 0 ? { cardLimit: data.cardLimit } : {}),
  };
}
