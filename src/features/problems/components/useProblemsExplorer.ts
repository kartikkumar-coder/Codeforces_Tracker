import { useMemo, useState } from 'react';
import type { CFProblem, CFProblemStats, CFSubmission } from '@/shared/types';
import type { ProblemRow, ProblemSortConfig, ProblemSortKey } from '@/features/problems/components/types';
import { submissionProblemKey } from '@/shared/lib/problemIdentity';
import type { ExplorerSnapshot, ProblemStatusFilter } from '@/features/problems/components/explorerHistory';

export interface ProblemsExplorerState {
  readonly searchQuery: string;
  readonly selectedRating: string;
  readonly selectedVerdict: string;
  readonly selectedStatus: ProblemStatusFilter;
  readonly selectedTags: string[];
  readonly showTagDropdown: boolean;
}

export interface ProblemsExplorer {
  readonly rows: readonly ProblemRow[];
  readonly allTags: string[];
  readonly totalProblems: number;
  readonly unidentifiedSubmissions: number;
  readonly state: ProblemsExplorerState;
  readonly hasFilters: boolean;
  readonly sortConfig: ProblemSortConfig;
  readonly setSearchQuery: (value: string) => void;
  readonly setSelectedRating: (value: string) => void;
  readonly setSelectedVerdict: (value: string) => void;
  readonly setSelectedStatus: (value: ProblemStatusFilter) => void;
  readonly setSelectedTags: (tags: string[]) => void;
  readonly toggleTagDropdown: () => void;
  readonly clearFilters: () => void;
  readonly toggleSort: (key: ProblemSortKey) => void;
}

function buildRows(
  submissions: CFSubmission[],
  state: ProblemsExplorerState,
  sortConfig: ProblemSortConfig
): ProblemRow[] {
  const problemMap = new Map<string, { problem: CFProblem; submissions: CFSubmission[] }>();
  for (const submission of submissions) {
    const key = submissionProblemKey(submission);
    if (key === null) continue;
    const existing = problemMap.get(key);
    if (existing) {
      existing.submissions.push(submission);
    } else {
      const problem = submission.problem.contestId === undefined && !submission.problem.problemsetName
        && submission.contestId && submission.contestId > 0
        ? { ...submission.problem, contestId: submission.contestId } : submission.problem;
      problemMap.set(key, { problem, submissions: [submission] });
    }
  }

  let rows = Array.from(problemMap.entries()).map(([key, data]) => {
    const problemSubmissions = [...data.submissions].sort((a, b) => b.id - a.id);
    const accepted = problemSubmissions.filter((entry) => entry.verdict === 'OK').length;
    const total = problemSubmissions.length;
    const acRate = total > 0 ? (accepted / total) * 100 : 0;
    const verdicts = problemSubmissions.reduce(
      (accumulator: Record<string, number>, entry) => {
        accumulator[entry.verdict] = (accumulator[entry.verdict] ?? 0) + 1;
        return accumulator;
      },
      {}
    );
    const latestVerdict = problemSubmissions[0]?.verdict ?? 'UNKNOWN';
    return { key, problem: data.problem, submissions: problemSubmissions, accepted, total, acRate, verdicts, latestVerdict };
  });

  if (state.searchQuery) {
    const query = state.searchQuery.toLowerCase();
    rows = rows.filter(
      (row) =>
        row.problem.name.toLowerCase().includes(query) ||
        `${row.problem.contestId ?? row.problem.problemsetName ?? ''}${row.problem.index}`.toLowerCase().includes(query) ||
        row.problem.tags.some((tag: string) => tag.toLowerCase().includes(query))
    );
  }

  if (state.selectedTags.length > 0) {
    rows = rows.filter((row) => state.selectedTags.some((tag) => row.problem.tags.includes(tag)));
  }

  if (state.selectedRating !== 'all') {
    const [min, max] = state.selectedRating.split('-').map(Number);
    rows = rows.filter(
      (row) => row.problem.rating && row.problem.rating >= min && row.problem.rating <= max
    );
  }

  if (state.selectedVerdict !== 'all') {
    rows = rows.filter((row) => row.latestVerdict === state.selectedVerdict);
  }
  if (state.selectedStatus !== 'all') {
    rows = rows.filter(row => state.selectedStatus === 'solved' ? row.accepted > 0 : row.accepted === 0);
  }

  rows.sort((a, b) => {
    const compare = (aValue: number | string, bValue: number | string) => {
      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    };
    if (sortConfig.key === 'submissions') return compare(a.total, b.total);
    if (sortConfig.key === 'acRate') return compare(a.acRate, b.acRate);
    if (sortConfig.key === 'rating') return compare(a.problem.rating ?? 0, b.problem.rating ?? 0);
    if (sortConfig.key === 'name') return compare(a.problem.name, b.problem.name);
    return 0;
  });

  return rows;
}
export function useProblemsExplorer(
  submissions: CFSubmission[] | null,
  stats: CFProblemStats | null,
  initial: Partial<ExplorerSnapshot> = {}
): ProblemsExplorer {
  const [searchQuery, setSearchQuery] = useState(initial.searchQuery ?? '');
  const [selectedTags, setSelectedTags] = useState<string[]>(initial.selectedTags ?? []);
  const [selectedRating, setSelectedRating] = useState<string>(initial.selectedRating ?? 'all');
  const [selectedVerdict, setSelectedVerdict] = useState<string>(initial.selectedVerdict ?? 'all');
  const [selectedStatus, setSelectedStatus] = useState<ProblemStatusFilter>(initial.selectedStatus ?? 'all');
  const [showTagDropdown, setShowTagDropdown] = useState(false);
  const [sortConfig, setSortConfig] = useState<ProblemSortConfig>(initial.sortConfig ?? {
    key: 'submissions',
    direction: 'desc',
  });

  const state = useMemo<ProblemsExplorerState>(
    () => ({ searchQuery, selectedRating, selectedVerdict, selectedStatus, selectedTags, showTagDropdown }),
    [searchQuery, selectedRating, selectedVerdict, selectedStatus, selectedTags, showTagDropdown]
  );

  const allTags = useMemo(
    () =>
      submissions ? Array.from(new Set(submissions.flatMap((entry) => entry.problem.tags))).sort() : [],
    [submissions]
  );

  const totalProblems = useMemo(() => {
    if (!submissions) return 0;
    return new Set(submissions.map(submissionProblemKey).filter((key): key is string => key !== null)).size;
  }, [submissions]);
  const unidentifiedSubmissions = useMemo(
    () => submissions?.filter(entry => submissionProblemKey(entry) === null).length ?? 0,
    [submissions],
  );

  const rows = useMemo(
    () => (submissions && stats ? buildRows(submissions, state, sortConfig) : []),
    [submissions, stats, state, sortConfig]
  );

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedTags([]);
    setSelectedRating('all');
    setSelectedVerdict('all');
    setSelectedStatus('all');
    setShowTagDropdown(false);
  };

  const toggleSort = (key: ProblemSortKey) => {
    setSortConfig((previous) => ({
      key,
      direction: previous.key === key && previous.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  return {
    rows,
    allTags,
    totalProblems,
    unidentifiedSubmissions,
    state,
    hasFilters:
      searchQuery !== '' ||
      selectedTags.length > 0 ||
      selectedRating !== 'all' ||
      selectedVerdict !== 'all' || selectedStatus !== 'all',
    sortConfig,
    setSearchQuery,
    setSelectedRating,
    setSelectedVerdict,
    setSelectedStatus,
    setSelectedTags,
    toggleTagDropdown: () => setShowTagDropdown((open) => !open),
    clearFilters,
    toggleSort,
  };
}
